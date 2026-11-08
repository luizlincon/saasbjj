"""Reconhecimento por terminal: varios rostos por quadro, cada um com a sua trilha.

Cada terminal tem o proprio rastreador (e o proprio lock), entao dois navegadores na
mesma academia nunca misturam votos. Cada rosto do quadro vira uma TRILHA acompanhada de
quadro em quadro; a trilha acumula votos de quem ela parece ser e, quando os votos
concordam, a pessoa e confirmada sozinha e entregue ao portal, que e o dono das regras
(financeiro, consentimento, turma, limite semanal).

Quem ja foi confirmado nao e vetorizado de novo (e a parte cara). O limiar e a margem
entre o primeiro e o segundo colocado continuam valendo: errar a crianca e pior do que
nao reconhecer; o caso duvidoso fica de fora e o professor fecha a chamada.

Privacidade: os quadros da camera vivem so na memoria, durante a chamada. Nada e gravado
em disco; so os recortes do CADASTRO (`cadastrar_rosto`) vao para o banco. E o estado
`vendo` nunca revela o aluno: a identidade so sai depois que as travas todas passaram.
"""

from __future__ import annotations

import sqlite3
import threading
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone
from typing import Callable, Collection
from uuid import uuid4

import numpy as np

from app import config, reconhecimento, sync
from app.vps import banco, desconhecidos
from app.vps.decisao import escolher_com_preferencia
from app.vps.rastreador import Rastreador, Trilha


class ErroCadastro(Exception):
    """Foto de cadastro recusada. `codigo` vai direto para o corpo do 422."""

    def __init__(self, codigo: str):
        super().__init__(codigo)
        self.codigo = codigo


class _Terminal:
    def __init__(self) -> None:
        self.rastreador = Rastreador(config.TTL_TRILHA_SEGUNDOS)
        self.lock = threading.Lock()
        self.ultima_confirmacao: dict[str, float] = {}
        #: alunos matriculados na turma da hora (enviados pelo portal); so desempatam
        self.preferidos: frozenset[str] = frozenset()
        self.preferidos_ate: float = 0.0


def _resposta(
    estado: str,
    progresso: float = 0.0,
    confianca: float = 0.0,
    aluno_id=None,
    site=None,
    rostos: int = 0,
    reconhecendo: int = 0,
    confirmados: list[dict] | None = None,
) -> dict:
    """Contrato do `/v1/reconhecer`. Os cinco primeiros campos sao o resumo (compativel com o
    terminal de uma pessoa so); `confirmados` traz TODOS os confirmados neste quadro."""
    return {
        "estado": estado,
        "progresso": round(float(progresso), 4),
        "confianca": round(float(confianca), 4),
        "aluno_id": aluno_id,
        "site": site,
        "rostos": rostos,
        "reconhecendo": reconhecendo,
        "confirmados": confirmados or [],
    }


def _votos_bastam(trilha: Trilha) -> bool:
    """Os votos da trilha ja permitem confirmar quem e?

    Caminho normal: VOTOS_POR_PESSOA quadros concordando. Caminho rapido: menos votos, mas com
    similaridade media bem acima do limiar. Nos dois, a maioria esmagadora dos votos da trilha
    precisa ser do mesmo aluno (CONCORDANCIA_MINIMA): quadros de rostos misturados nao confirmam.
    """
    vencedor = trilha.vencedor()
    if vencedor is None:
        return False
    _, votos, media = vencedor
    if votos / trilha.total_votos < config.CONCORDANCIA_MINIMA:
        return False
    if votos >= config.VOTOS_POR_PESSOA:
        return True
    return votos >= config.VOTOS_RAPIDOS and media >= config.LIMIAR_SIMILARIDADE + config.SIMILARIDADE_RAPIDA_EXTRA


class Servico:
    def __init__(
        self,
        conn_factory: Callable[[], sqlite3.Connection],
        reconhecedor: reconhecimento.Reconhecedor,
        enviar_match: Callable[[dict], dict],
    ):
        self._conn_factory = conn_factory
        self.reconhecedor = reconhecedor
        self.nome_modelo = reconhecedor.nome_modelo
        self._enviar_match = enviar_match
        self._catalogo: list[tuple[str, np.ndarray]] = []
        self._terminais: dict[str, _Terminal] = {}
        # Uma conexao SQLite compartilhada entre threads: serializa o acesso.
        self._lock_db = threading.RLock()
        self._lock_geral = threading.Lock()

    # ----------------------------------------------------------------- infra

    def recarregar(self) -> int:
        """Rele os vetores do banco. Chamado a cada cadastro ou exclusao."""
        with self._lock_db:
            catalogo = banco.carregar_catalogo(self._conn_factory(), self.nome_modelo)
        with self._lock_geral:
            self._catalogo = catalogo
        return len(catalogo)

    def _terminal(self, terminal_id: str) -> _Terminal:
        with self._lock_geral:
            terminal = self._terminais.get(terminal_id)
            if terminal is None:
                terminal = self._terminais[terminal_id] = _Terminal()
            return terminal

    def definir_contexto(self, terminal_id: str, alunos: Collection[str], agora: float) -> int:
        """Alunos matriculados na turma da hora. Servem so de desempate (ver `decisao`)."""
        terminal = self._terminal(terminal_id)
        with terminal.lock:
            terminal.preferidos = frozenset(alunos)
            terminal.preferidos_ate = agora + config.CONTEXTO_TTL_SEGUNDOS
            return len(terminal.preferidos)

    # ------------------------------------------------------------ reconhecer

    def processar(self, terminal_id: str, frame: np.ndarray, agora: float) -> dict:
        """Um quadro de um terminal -> estado para a tela, com todos os confirmados.

        `agora` e o relogio monotonico (trilhas e cooldown); o carimbo enviado ao portal usa a
        hora real.
        """
        terminal = self._terminal(terminal_id)
        with terminal.lock:
            caixas = [
                c for c in self.reconhecedor.detectar_caixas(frame) if c.largura >= config.LARGURA_MIN_RECONHECER
            ]
            trilhas = terminal.rastreador.atualizar([c.bbox for c in caixas], agora)
            with self._lock_geral:
                catalogo = self._catalogo
            preferidos = terminal.preferidos if agora <= terminal.preferidos_ate else frozenset()

            # 1. Vota: so quem ainda nao foi confirmado, os rostos maiores (mais perto) primeiro.
            vetorizados = 0
            desconhecido_agora = False
            melhor_desconhecido = 0.0
            for i in sorted(range(len(caixas)), key=lambda k: -caixas[k].largura):
                trilha = trilhas[i]
                trilha.quadros += 1
                if trilha.confirmado is not None or vetorizados >= config.MAX_VETORES_QUADRO:
                    continue
                # Quem ja falhou muitas vezes sem nunca receber um voto (visitante, pai) so e tentado de 3 em 3 quadros.
                if not trilha.votos and trilha.desconhecidos >= config.DESCONHECIDOS_ESPACAR and trilha.quadros % 3 != 0:
                    continue
                vetor = self.reconhecedor.vetorizar(frame, caixas[i])
                vetorizados += 1
                aluno_id, confianca = escolher_com_preferencia(vetor, catalogo, preferidos)
                if aluno_id is None:
                    trilha.desconhecidos += 1
                    trilha.melhor_desconhecido = max(trilha.melhor_desconhecido, confianca)
                    desconhecido_agora = True
                    melhor_desconhecido = max(melhor_desconhecido, confianca)
                    if (
                        not trilha.votos
                        and not trilha.desconhecido_registrado
                        and trilha.desconhecidos >= config.DESCONHECIDOS_REGISTRAR
                    ):
                        self._guardar_desconhecido(terminal_id, trilha, frame, caixas[i], vetor)
                else:
                    trilha.votos.setdefault(aluno_id, []).append(confianca)

            # 2. Quem ja pode ser confirmado, sem o mesmo aluno em duas trilhas ao mesmo tempo.
            vivos = {t.confirmado for t in trilhas if t.confirmado is not None}
            prontos: dict[str, tuple[Trilha, float]] = {}
            progresso = 0.0
            reconhecendo = 0
            for trilha in trilhas:
                if trilha.confirmado is not None:
                    continue
                vencedor = trilha.vencedor()
                if vencedor is None:
                    continue
                aluno_id, votos, media = vencedor
                reconhecendo += 1
                progresso = max(progresso, min(1.0, votos / config.VOTOS_POR_PESSOA))
                if not _votos_bastam(trilha):
                    continue
                if aluno_id in vivos or (aluno_id in prontos and prontos[aluno_id][1] >= media):
                    # Outro rosto na imagem ja e (ou parece mais) esse aluno: um aluno so tem um rosto.
                    trilha.votos.clear()
                    continue
                if aluno_id in prontos:
                    prontos[aluno_id][0].votos.clear()
                prontos[aluno_id] = (trilha, media)

            # 3. Cooldown por aluno: dentro dele a trilha fica marcada, sem reenviar ao portal.
            enviar: list[tuple[Trilha, str, float]] = []
            for aluno_id, (trilha, media) in prontos.items():
                ultima = terminal.ultima_confirmacao.get(aluno_id)
                if ultima is not None and agora - ultima <= config.COOLDOWN_ALUNO_SEGUNDOS:
                    trilha.confirmado = aluno_id
                    self._desfazer_desconhecido(trilha)
                    continue
                terminal.ultima_confirmacao[aluno_id] = agora
                enviar.append((trilha, aluno_id, media))
            if len(terminal.ultima_confirmacao) > 500:
                terminal.ultima_confirmacao = {
                    a: t for a, t in terminal.ultima_confirmacao.items() if agora - t <= config.COOLDOWN_ALUNO_SEGUNDOS
                }

            # 4. Entrega ao portal, todos de uma vez (cada chamada espera o banco do portal).
            confirmados: list[dict] = []
            if enviar:
                with ThreadPoolExecutor(max_workers=min(4, len(enviar))) as pool:
                    sites = list(pool.map(lambda x: self._avisar_portal(terminal_id, x[1], x[2]), enviar))
                for (trilha, aluno_id, media), site in zip(enviar, sites):
                    trilha.confirmado = aluno_id
                    self._desfazer_desconhecido(trilha)
                    confirmados.append({"aluno_id": aluno_id, "confianca": round(float(media), 4), "site": site})

        # Rosto que ainda nao recebeu nenhum voto e ja falhou conta como desconhecido, mesmo no quadro em que foi pulado.
        sem_voto = [t for t in trilhas if t.confirmado is None and not t.votos and t.desconhecidos > 0]
        if sem_voto:
            desconhecido_agora = True
            melhor_desconhecido = max(melhor_desconhecido, max(t.melhor_desconhecido for t in sem_voto))

        rostos = len(caixas)
        if confirmados:
            primeiro = confirmados[0]
            return _resposta(
                "confirmado",
                progresso=1.0,
                confianca=primeiro["confianca"],
                aluno_id=primeiro["aluno_id"],
                site=primeiro["site"],
                rostos=rostos,
                reconhecendo=reconhecendo,
                confirmados=confirmados,
            )
        if reconhecendo:
            return _resposta("vendo", progresso=progresso, rostos=rostos, reconhecendo=reconhecendo)
        if desconhecido_agora:
            return _resposta("desconhecido", confianca=melhor_desconhecido, rostos=rostos)
        if rostos:
            # Todos os rostos da imagem ja foram confirmados (ou passaram do teto por quadro).
            return _resposta("vendo", progresso=1.0, rostos=rostos)
        return _resposta("ocioso")

    # -------------------------------------------------------- nao identificados

    def _guardar_desconhecido(self, terminal_id: str, trilha: Trilha, frame: np.ndarray, caixa, vetor: np.ndarray) -> None:
        """Guarda o rosto de quem nao foi reconhecido (por poucas horas, ver `desconhecidos.py`). Nunca derruba o quadro."""
        trilha.desconhecido_registrado = True  # uma tentativa por trilha, mesmo se falhar
        try:
            recorte = desconhecidos.recortar_rosto(frame, caixa.bbox)
            if recorte is None:
                return
            with self._lock_db:
                trilha.desconhecido_id, _ = desconhecidos.registrar(
                    self._conn_factory(), recorte, vetor, self.nome_modelo, terminal_id
                )
        except Exception:  # noqa: BLE001 - guardar foto e acessorio: o reconhecimento segue
            trilha.desconhecido_id = None

    def _desfazer_desconhecido(self, trilha: Trilha) -> None:
        """A pessoa foi reconhecida depois: ela nao era uma desconhecida."""
        if trilha.desconhecido_id is None:
            return
        try:
            with self._lock_db:
                desconhecidos.desfazer(self._conn_factory(), trilha.desconhecido_id)
        except Exception:  # noqa: BLE001
            pass
        trilha.desconhecido_id = None

    def listar_desconhecidos(self) -> list[dict]:
        with self._lock_db:
            conn = self._conn_factory()
            desconhecidos.purgar(conn)
            return desconhecidos.listar(conn)

    def foto_desconhecido(self, id_: str):
        with self._lock_db:
            return desconhecidos.caminho_da_foto(self._conn_factory(), id_)

    def excluir_desconhecido(self, id_: str) -> bool:
        with self._lock_db:
            return desconhecidos.excluir(self._conn_factory(), id_)

    def purgar_desconhecidos(self) -> int:
        with self._lock_db:
            return desconhecidos.purgar(self._conn_factory())

    def _avisar_portal(self, terminal_id: str, aluno_id: str, confianca: float) -> dict | None:
        """Entrega o reconhecimento ao portal; se falhar, vai para a fila."""
        agora = datetime.now(timezone.utc)
        id_evento = str(uuid4())
        payload = {
            "idEvento": id_evento,
            "studentId": aluno_id,
            "similarity": round(float(confianca), 4),
            "terminalId": terminal_id,
            "occurredAt": agora.isoformat(timespec="milliseconds").replace("+00:00", "Z"),
        }
        try:
            resposta = self._enviar_match(payload)
        except Exception:  # noqa: BLE001 - portal fora do ar nao pode derrubar o terminal
            with self._lock_db:
                sync.enfileirar(self._conn_factory(), id_evento, payload, config.agora().isoformat())
            return None

        if not isinstance(resposta, dict) or "status" not in resposta:
            return None  # portal respondeu 2xx mas sem veredito utilizavel
        return {
            "status": resposta.get("status"),
            "primeiro_nome": resposta.get("primeiroNome"),
            "turma": resposta.get("turma"),
        }

    # -------------------------------------------------------------- cadastro

    def cadastrar_rosto(self, aluno_id: str, frame: np.ndarray, quando: datetime) -> dict:
        """Guarda UM rosto do aluno. Exige exatamente um rosto, grande o bastante.

        Qualquer segundo rosto no quadro recusa a foto: no cadastro, vetor de
        outra pessoa sob o nome do aluno seria o pior erro possivel.
        """
        rostos = self.reconhecedor.detectar(frame)
        if not rostos:
            raise ErroCadastro("nenhum_rosto")
        if len(rostos) > 1:
            raise ErroCadastro("varios_rostos")
        rosto = rostos[0]
        if rosto.largura < config.LARGURA_MIN_ROSTO:
            raise ErroCadastro("rosto_pequeno")
        if rosto.recorte is None:
            raise ErroCadastro("imagem_invalida")

        with self._lock_db:
            conn = self._conn_factory()
            banco.adicionar_rosto(conn, aluno_id, rosto.recorte, rosto.vetor, self.nome_modelo, quando)
            total = banco.contar_rostos(conn, aluno_id)
        self.recarregar()
        return {"rostos": total}

    def excluir(self, aluno_id: str) -> int:
        with self._lock_db:
            removidos = banco.excluir_biometria(self._conn_factory(), aluno_id)
        self.recarregar()
        return removidos

    # ----------------------------------------------------------------- saude

    def estatisticas(self) -> dict:
        with self._lock_db:
            conn = self._conn_factory()
            return {
                "alunos": banco.contar_alunos(conn),
                "rostos": banco.contar_rostos(conn),
                "pendentes": sync.total_pendentes(conn),
            }
