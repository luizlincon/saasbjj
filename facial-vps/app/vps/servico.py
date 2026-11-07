"""Reconhecimento por terminal: o motor do totem, sem camera e sem laco.

Cada terminal tem o proprio `Votador` (e o proprio lock), entao dois navegadores
na mesma academia nunca misturam votos. A decisao de quem e a pessoa continua
sendo a do totem (`escolher_aluno` com limiar e margem, mais o voto de frames);
o que muda e que o resultado nao vira presenca aqui: vira uma chamada ao portal,
que e o dono das regras (financeiro, consentimento, turma, limite semanal).

Privacidade: os quadros da camera vivem so na memoria, durante a chamada. Nada
e gravado em disco; so os recortes do CADASTRO (`cadastrar_rosto`) vao para o
banco. E o estado `vendo` nunca revela o aluno: a identidade so sai depois que
as travas todas passaram.
"""

from __future__ import annotations

import sqlite3
import threading
from datetime import datetime, timezone
from typing import Callable
from uuid import uuid4

import numpy as np

from app import config, reconhecimento, sync
from app.votador import Votador
from app.vps import banco


class ErroCadastro(Exception):
    """Foto de cadastro recusada. `codigo` vai direto para o corpo do 422."""

    def __init__(self, codigo: str):
        super().__init__(codigo)
        self.codigo = codigo


class _Terminal:
    def __init__(self) -> None:
        self.votador = Votador(config.FRAMES_CONCORDANTES, config.COOLDOWN_SEGUNDOS)
        self.lock = threading.Lock()


def _resposta(estado: str, progresso: float = 0.0, confianca: float = 0.0, aluno_id=None, site=None) -> dict:
    return {
        "estado": estado,
        "progresso": round(float(progresso), 4),
        "confianca": round(float(confianca), 4),
        "aluno_id": aluno_id,
        "site": site,
    }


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

    # ------------------------------------------------------------ reconhecer

    def processar(self, terminal_id: str, frame: np.ndarray, agora: float) -> dict:
        """Um quadro de um terminal -> estado para a tela.

        `agora` e o relogio monotonico (voto e cooldown); o carimbo enviado ao
        portal usa a hora real.
        """
        terminal = self._terminal(terminal_id)
        with terminal.lock:
            rosto = reconhecimento.maior_rosto(self.reconhecedor.detectar(frame))

            # Sem rosto, ou rosto longe demais: quem treina ao fundo da sala
            # nao esta fazendo check-in.
            if rosto is None or rosto.largura < config.LARGURA_MIN_ROSTO:
                terminal.votador.votar(None, agora)
                return _resposta("ocioso")

            with self._lock_geral:
                catalogo = self._catalogo
            aluno_id, confianca = reconhecimento.escolher_aluno(rosto.vetor, catalogo)

            if aluno_id is None:
                terminal.votador.votar(None, agora)
                return _resposta("desconhecido", confianca=confianca)

            confirmado = terminal.votador.votar(aluno_id, agora)
            if confirmado is None:
                _, contagem = terminal.votador.progresso
                # Contagem zerada com um aluno em vista = sequencia completa
                # dentro do cooldown: nada a reenviar, barra cheia.
                progresso = contagem / terminal.votador.frames_necessarios if contagem else 1.0
                return _resposta("vendo", progresso=progresso, confianca=confianca)

            site = self._avisar_portal(terminal_id, confirmado, confianca)
            return _resposta("confirmado", progresso=1.0, confianca=confianca, aluno_id=confirmado, site=site)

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
