"""Reconhecimento por terminal: varios rostos por quadro, cada um com a sua trilha.

Cada terminal tem o proprio rastreador (e o proprio lock), entao dois navegadores na
mesma academia nunca misturam votos. Cada rosto do quadro vira uma TRILHA acompanhada de
quadro em quadro; a trilha acumula votos de quem ela parece ser e, quando os votos
concordam, a pessoa e confirmada sozinha e entregue ao portal, que e o dono das regras
(financeiro, consentimento, turma, limite semanal).

Quem ja foi confirmado nao e vetorizado de novo a cada quadro (e a parte cara), mas e
REVISTO de tempos em tempos: se o rosto deixou de parecer o da confirmacao (duas pessoas
se cruzaram e a trilha trocou de dono), a confirmacao e anulada e a trilha recomeca. O
limiar e a margem entre o primeiro e o segundo colocado continuam valendo: errar a crianca
e pior do que nao reconhecer; o caso duvidoso fica de fora e o professor fecha a chamada.

Votos valem numa janela de tempo e quadros desconhecidos contam contra a trilha: um
visitante parado nao acumula votos esparsos ate virar "aluno".

Concorrencia: so UMA inferencia roda por vez (1 CPU); quem espera mais que a fila curta
recebe `ServicoOcupado` (a API responde 503 + Retry-After). A chamada ao portal acontece
FORA do lock do terminal.

Privacidade: os quadros da camera vivem so na memoria, durante a chamada. Nada e gravado
em disco; so os recortes do CADASTRO (`cadastrar_rosto`) vao para o banco. E o estado
`vendo` nunca revela o aluno: a identidade so sai depois que as travas todas passaram.
"""

from __future__ import annotations

import json
import logging
import sqlite3
import threading
from concurrent.futures import ThreadPoolExecutor
from contextlib import contextmanager
from datetime import datetime, timezone
from typing import Callable, Collection
from uuid import uuid4

import numpy as np

from app import config, reconhecimento, sync
from app.reconhecimento import similaridade
from app.vps import banco, desconhecidos, qualidade
from app.vps.decisao import decidir
from app.vps.rastreador import Rastreador, Trilha
from app.vps.tokens import ACADEMIA_PADRAO

_log = logging.getLogger("facial_vps.calibracao")


def _curto(aluno_id: str | None) -> str | None:
    """So 8 caracteres do UUID vao para o log."""
    return aluno_id[:8] if aluno_id else None


def _registrar(evento: dict) -> None:
    """Uma linha JSON por decisao (calibracao). Nunca derruba o quadro."""
    if not config.LOG_CALIBRACAO:
        return
    try:
        _log.info(json.dumps(evento, ensure_ascii=False, separators=(",", ":"), default=float))
    except Exception:  # noqa: BLE001
        pass


class ErroCadastro(Exception):
    """Foto de cadastro recusada. `codigo` vai para o corpo do erro; `status` e 422 (409 para duplicidade)."""

    def __init__(self, codigo: str, status: int = 422):
        super().__init__(codigo)
        self.codigo = codigo
        self.status = status
        self.mensagem = qualidade.MENSAGENS.get(codigo)


class ServicoOcupado(Exception):
    """Fila de inferencia cheia: o cliente deve tentar de novo daqui a pouco (503 + Retry-After)."""


class _Terminal:
    def __init__(self, academia_id: str) -> None:
        self.academia_id = academia_id
        self.rastreador = Rastreador()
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
    precisa ser do mesmo aluno (CONCORDANCIA_MINIMA) e os quadros DESCONHECIDOS da mesma trilha
    (na janela) nao podem dominar (CONCORDANCIA_COM_DESCONHECIDOS). Os votos ja chegam aqui
    limitados a janela movel (`Trilha.expirar`).
    """
    vencedor = trilha.vencedor()
    if vencedor is None:
        return False
    _, votos, media = vencedor
    if votos / trilha.total_votos < config.CONCORDANCIA_MINIMA:
        return False
    if votos / (trilha.total_votos + len(trilha.desconhecidos_t)) < config.CONCORDANCIA_COM_DESCONHECIDOS:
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
        #: vetores por academia: um terminal so compara com os alunos da propria academia
        self._catalogo: dict[str, list[tuple[str, np.ndarray]]] = {}
        self._terminais: dict[str, _Terminal] = {}
        # Uma conexao SQLite compartilhada entre threads: serializa o acesso.
        self._lock_db = threading.RLock()
        self._lock_geral = threading.Lock()
        # Uma inferencia ONNX por vez (1 CPU); `_esperando` limita a fila curta.
        self._vaga = threading.Semaphore(1)
        self._lock_fila = threading.Lock()
        self._esperando = 0

    # ----------------------------------------------------------------- infra

    @contextmanager
    def _vaga_inferencia(self):
        """Reserva a vez da inferencia. Fila cheia ou espera longa demais: `ServicoOcupado`."""
        if not self._vaga.acquire(blocking=False):
            with self._lock_fila:
                if self._esperando >= config.FILA_MAX_INFERENCIA:
                    raise ServicoOcupado()
                self._esperando += 1
            try:
                obteve = self._vaga.acquire(timeout=config.ESPERA_MAX_INFERENCIA_SEGUNDOS)
            finally:
                with self._lock_fila:
                    self._esperando -= 1
            if not obteve:
                raise ServicoOcupado()
        try:
            yield
        finally:
            self._vaga.release()

    def recarregar(self) -> int:
        """Rele os vetores do banco. Chamado a cada cadastro ou exclusao."""
        with self._lock_db:
            catalogo = banco.carregar_catalogos(self._conn_factory(), self.nome_modelo)
        with self._lock_geral:
            self._catalogo = catalogo
        return sum(len(v) for v in catalogo.values())

    def _terminal(self, terminal_id: str, academia_id: str = ACADEMIA_PADRAO) -> _Terminal:
        # A chave leva a academia: "recepcao" de uma academia nunca divide trilha, cooldown nem contexto com a de outra.
        chave = f"{academia_id}:{terminal_id}"
        with self._lock_geral:
            terminal = self._terminais.get(chave)
            if terminal is None:
                terminal = self._terminais[chave] = _Terminal(academia_id)
            return terminal

    def definir_contexto(
        self, terminal_id: str, alunos: Collection[str], agora: float, academia_id: str = ACADEMIA_PADRAO
    ) -> int:
        """Alunos matriculados na turma da hora. Servem so de desempate (ver `decisao`)."""
        terminal = self._terminal(terminal_id, academia_id)
        with terminal.lock:
            terminal.preferidos = frozenset(alunos)
            terminal.preferidos_ate = agora + config.CONTEXTO_TTL_SEGUNDOS
            return len(terminal.preferidos)

    # ------------------------------------------------------------ reconhecer

    def _votar(
        self,
        terminal_id: str,
        academia_id: str,
        trilha: Trilha,
        caixa,
        vetor: np.ndarray,
        catalogo,
        preferidos,
        frame: np.ndarray,
        agora: float,
    ) -> tuple[bool, float]:
        """Compara UM vetor com o catalogo e soma o voto (ou o quadro desconhecido) na trilha.

        Devolve `(foi_desconhecido, melhor_score)`.
        """
        d = decidir(vetor, catalogo, preferidos)
        trilha.ult_candidato = d.candidato
        trilha.ult_melhor = d.score
        trilha.ult_segundo = d.segundo
        trilha.ult_largura = caixa.largura
        trilha.ult_det_score = caixa.qualidade
        if d.aluno_id is None:
            trilha.registrar_desconhecido(agora)
            trilha.melhor_desconhecido = max(trilha.melhor_desconhecido, d.score)
            if (
                not trilha.votos
                and not trilha.desconhecido_registrado
                and trilha.desconhecidos >= config.DESCONHECIDOS_REGISTRAR
            ):
                self._guardar_desconhecido(terminal_id, academia_id, trilha, frame, caixa, vetor)
            return True, d.score
        trilha.registrar_voto(d.aluno_id, d.score, agora, vetor)
        return False, d.score

    def _log_trilha(self, terminal_id: str, trilha: Trilha, resultado: str, aluno_id: str | None = None, **extra) -> None:
        vencedor = trilha.vencedor()
        _registrar(
            {
                "evt": "trilha",
                "terminal": terminal_id,
                "resultado": resultado,
                "aluno": _curto(aluno_id or (vencedor[0] if vencedor else trilha.ult_candidato)),
                "melhor": round(trilha.ult_melhor, 4),
                "segundo": None if trilha.ult_segundo is None else round(trilha.ult_segundo, 4),
                "largura": trilha.ult_largura,
                "det_score": None if trilha.ult_det_score is None else round(trilha.ult_det_score, 3),
                "votos": vencedor[1] if vencedor else 0,
                "desconhecidos": trilha.desconhecidos,
                "quadros": trilha.quadros,
                **extra,
            }
        )

    def _marcar_confirmada(self, trilha: Trilha, aluno_id: str, agora: float) -> None:
        trilha.vetor_confirmado = trilha.vetor_do_vencedor(aluno_id)
        trilha.confirmado = aluno_id
        trilha.verificado_em = agora

    def processar(
        self, terminal_id: str, frame: np.ndarray, agora: float, academia_id: str = ACADEMIA_PADRAO
    ) -> dict:
        """Um quadro de um terminal -> estado para a tela, com todos os confirmados.

        `agora` e o relogio monotonico (trilhas e cooldown); o carimbo enviado ao portal usa a
        hora real. Levanta `ServicoOcupado` se a fila de inferencia estiver cheia.
        """
        terminal = self._terminal(terminal_id, academia_id)
        with terminal.lock:
            with self._vaga_inferencia():
                caixas = [
                    c for c in self.reconhecedor.detectar_caixas(frame) if c.largura >= config.LARGURA_MIN_RECONHECER
                ]
                trilhas = terminal.rastreador.atualizar([c.bbox for c in caixas], agora)
                for velha in terminal.rastreador.expiradas:
                    if velha.confirmado is None and (velha.votos or velha.desconhecidos):
                        self._log_trilha(terminal_id, velha, "desconhecido" if not velha.votos else "indeciso")
                for trilha in trilhas:
                    trilha.expirar(agora, config.JANELA_VOTOS_SEGUNDOS)
                with self._lock_geral:
                    catalogo = self._catalogo.get(academia_id, [])
                preferidos = terminal.preferidos if agora <= terminal.preferidos_ate else frozenset()

                # 1. Vota: so quem ainda nao foi confirmado, os rostos maiores (mais perto) primeiro.
                vetorizados = 0
                desconhecido_agora = False
                melhor_desconhecido = 0.0
                ordem = sorted(range(len(caixas)), key=lambda k: -caixas[k].largura)
                for trilha in trilhas:
                    trilha.quadros += 1
                for i in ordem:
                    trilha = trilhas[i]
                    if trilha.confirmado is not None:
                        continue
                    if vetorizados >= config.MAX_VETORES_QUADRO:
                        break
                    # Quem ja falhou muitas vezes sem nunca receber um voto (visitante, pai) so e tentado de 3 em 3 quadros.
                    if (
                        not trilha.votos
                        and trilha.desconhecidos >= config.DESCONHECIDOS_ESPACAR
                        and trilha.quadros % 3 != 0
                    ):
                        continue
                    vetor = self.reconhecedor.vetorizar(frame, caixas[i])
                    vetorizados += 1
                    foi_desc, score = self._votar(
                        terminal_id, academia_id, trilha, caixas[i], vetor, catalogo, preferidos, frame, agora
                    )
                    if foi_desc:
                        desconhecido_agora = True
                        melhor_desconhecido = max(melhor_desconhecido, score)

                # 1b. Quem ja esta confirmado e revisto de tempos em tempos, com o que sobrar do teto:
                # se o rosto mudou (pessoas que se cruzaram), a trilha recomeca.
                for i in ordem:
                    trilha = trilhas[i]
                    if vetorizados >= config.MAX_VETORES_QUADRO:
                        break
                    if (
                        trilha.confirmado is None
                        or trilha.vetor_confirmado is None
                        or agora - trilha.verificado_em < config.REVERIFICAR_SEGUNDOS
                    ):
                        continue
                    vetor = self.reconhecedor.vetorizar(frame, caixas[i])
                    vetorizados += 1
                    trilha.verificado_em = agora
                    mesma = similaridade(vetor, trilha.vetor_confirmado)
                    if mesma >= config.LIMIAR_MESMA_PESSOA:
                        continue
                    self._log_trilha(
                        terminal_id, trilha, "trilha_trocada", aluno_id=trilha.confirmado, mesma_pessoa=round(mesma, 4)
                    )
                    trilha.resetar()
                    foi_desc, score = self._votar(
                        terminal_id, academia_id, trilha, caixas[i], vetor, catalogo, preferidos, frame, agora
                    )
                    if foi_desc:
                        desconhecido_agora = True
                        melhor_desconhecido = max(melhor_desconhecido, score)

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
                    trilha.limpar_votos()
                    continue
                if aluno_id in prontos:
                    prontos[aluno_id][0].limpar_votos()
                prontos[aluno_id] = (trilha, media)

            # 3. Cooldown por aluno: dentro dele a trilha fica marcada, sem reenviar ao portal.
            # Para quem vai ao portal, a trilha e o cooldown ficam marcados JA (provisorio) para um quadro
            # concorrente nao enviar de novo enquanto a chamada, feita fora do lock, nao volta.
            enviar: list[tuple[Trilha, str, float]] = []
            for aluno_id, (trilha, media) in prontos.items():
                ultima = terminal.ultima_confirmacao.get(aluno_id)
                if ultima is not None and agora - ultima <= config.COOLDOWN_ALUNO_SEGUNDOS:
                    self._marcar_confirmada(trilha, aluno_id, agora)
                    self._desfazer_desconhecido(trilha)
                    self._log_trilha(terminal_id, trilha, "confirmado", aluno_id=aluno_id, cooldown=True)
                    continue
                terminal.ultima_confirmacao[aluno_id] = agora
                self._marcar_confirmada(trilha, aluno_id, agora)
                enviar.append((trilha, aluno_id, media))
            if len(terminal.ultima_confirmacao) > 500:
                terminal.ultima_confirmacao = {
                    a: t for a, t in terminal.ultima_confirmacao.items() if agora - t <= config.COOLDOWN_ALUNO_SEGUNDOS
                }

        # 4. Entrega ao portal, todos de uma vez, SEM segurar o lock do terminal (cada chamada espera a rede).
        confirmados: list[dict] = []
        if enviar:

            def _um(item):
                try:
                    return self._avisar_portal(terminal_id, item[1], item[2])
                except Exception:  # noqa: BLE001 - nem fila nem portal: tratado como falha
                    return False, None

            with ThreadPoolExecutor(max_workers=min(4, len(enviar))) as pool:
                resultados = list(pool.map(_um, enviar))
            with terminal.lock:
                for (trilha, aluno_id, media), (aceito, site) in zip(enviar, resultados):
                    if not aceito:
                        # Nem o portal nem a fila receberam: desfaz a marca provisoria e tenta no proximo quadro.
                        if trilha.confirmado == aluno_id:
                            trilha.confirmado = None
                            trilha.vetor_confirmado = None
                        if terminal.ultima_confirmacao.get(aluno_id) == agora:
                            del terminal.ultima_confirmacao[aluno_id]
                        self._log_trilha(terminal_id, trilha, "falha_ao_enviar", aluno_id=aluno_id)
                        continue
                    self._desfazer_desconhecido(trilha)
                    self._log_trilha(terminal_id, trilha, "confirmado", aluno_id=aluno_id, media=round(float(media), 4))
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

    def _guardar_desconhecido(
        self, terminal_id: str, academia_id: str, trilha: Trilha, frame: np.ndarray, caixa, vetor: np.ndarray
    ) -> None:
        """Guarda o rosto de quem nao foi reconhecido (por poucas horas, ver `desconhecidos.py`). Nunca derruba o quadro."""
        trilha.desconhecido_registrado = True  # uma tentativa por trilha, mesmo se falhar
        try:
            recorte = desconhecidos.recortar_rosto(frame, caixa.bbox)
            if recorte is None:
                return
            with self._lock_db:
                trilha.desconhecido_id, _ = desconhecidos.registrar(
                    self._conn_factory(), recorte, vetor, self.nome_modelo, terminal_id, academia_id=academia_id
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

    def listar_desconhecidos(self, academia_id: str = ACADEMIA_PADRAO) -> list[dict]:
        with self._lock_db:
            conn = self._conn_factory()
            desconhecidos.purgar(conn)
            return desconhecidos.listar(conn, academia_id)

    def foto_desconhecido(self, id_: str, academia_id: str = ACADEMIA_PADRAO):
        with self._lock_db:
            return desconhecidos.caminho_da_foto(self._conn_factory(), id_, academia_id)

    def excluir_desconhecido(self, id_: str, academia_id: str = ACADEMIA_PADRAO) -> bool:
        with self._lock_db:
            return desconhecidos.excluir(self._conn_factory(), id_, academia_id)

    def purgar_desconhecidos(self) -> int:
        with self._lock_db:
            return desconhecidos.purgar(self._conn_factory())

    def _avisar_portal(self, terminal_id: str, aluno_id: str, confianca: float) -> tuple[bool, dict | None]:
        """Entrega o reconhecimento ao portal; se falhar, vai para a fila.

        Devolve `(aceito, site)`. `aceito` e verdadeiro se o portal respondeu com sucesso OU o evento
        foi para a fila de reenvio; falso so se nem a fila gravou (a confirmacao nao pode ser dada).
        """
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
            try:
                with self._lock_db:
                    sync.enfileirar(self._conn_factory(), id_evento, payload, config.agora().isoformat())
            except Exception:  # noqa: BLE001
                return False, None
            return True, None

        if not isinstance(resposta, dict) or "status" not in resposta:
            return True, None  # portal respondeu 2xx mas sem veredito utilizavel
        return True, {
            "status": resposta.get("status"),
            "primeiro_nome": resposta.get("primeiroNome"),
            "turma": resposta.get("turma"),
        }

    # -------------------------------------------------------------- cadastro

    def cadastrar_rosto(
        self, aluno_id: str, frame: np.ndarray, quando: datetime, academia_id: str = ACADEMIA_PADRAO
    ) -> dict:
        """Guarda UM rosto do aluno. Exige exatamente um rosto, de boa qualidade, que nao seja de outro aluno.

        Qualquer segundo rosto no quadro recusa a foto: no cadastro, vetor de
        outra pessoa sob o nome do aluno seria o pior erro possivel. Pela mesma razao o vetor e
        comparado com o de TODOS os outros alunos (duplicidade). Com `VETORES_MAX_POR_ALUNO`
        atingido, o rosto mais antigo do aluno e substituido.
        """
        with self._vaga_inferencia():
            rostos = self.reconhecedor.detectar(frame)
        if not rostos:
            raise ErroCadastro("nenhum_rosto")
        if len(rostos) > 1:
            raise ErroCadastro("varios_rostos")
        rosto = rostos[0]
        medidas = qualidade.medir(rosto)
        motivo = qualidade.avaliar(rosto)
        if motivo is None and rosto.recorte is None:
            motivo = "imagem_invalida"
        if motivo is not None:
            _registrar({"evt": "cadastro", "resultado": motivo, "aluno": _curto(aluno_id), **medidas})
            raise ErroCadastro(motivo)

        with self._lock_db:
            conn = self._conn_factory()
            maior, outro = -1.0, None
            # Duplicidade so DENTRO da academia: o aviso "rosto parecido" nunca revela quem treina em outra academia.
            for dono, referencia in banco.carregar_catalogo(conn, self.nome_modelo, academia_id):
                if dono == aluno_id:
                    continue
                s = similaridade(rosto.vetor, referencia)
                if s > maior:
                    maior, outro = s, dono
            if maior > config.LIMIAR_DUPLICIDADE_CADASTRO:
                _registrar(
                    {
                        "evt": "cadastro",
                        "resultado": "rosto_parecido_com_outro_aluno",
                        "aluno": _curto(aluno_id),
                        "parecido_com": _curto(outro),
                        "similaridade": round(maior, 4),
                        **medidas,
                    }
                )
                raise ErroCadastro("rosto_parecido_com_outro_aluno", status=409)
            banco.adicionar_rosto(conn, aluno_id, rosto.recorte, rosto.vetor, self.nome_modelo, quando, academia_id)
            substituidos = banco.podar_rostos(conn, aluno_id, config.VETORES_MAX_POR_ALUNO)
            total = banco.contar_rostos(conn, aluno_id)
        self.recarregar()
        _registrar(
            {
                "evt": "cadastro",
                "resultado": "ok",
                "aluno": _curto(aluno_id),
                "maior_similaridade_outro": round(maior, 4) if maior > -1.0 else None,
                "substituidos": substituidos,
                **medidas,
            }
        )
        resposta = {"rostos": total}
        if substituidos:
            resposta["substituidos"] = substituidos
        return resposta

    def excluir(self, aluno_id: str, academia_id: str = ACADEMIA_PADRAO) -> int:
        with self._lock_db:
            removidos = banco.excluir_biometria(self._conn_factory(), aluno_id, academia_id)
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
