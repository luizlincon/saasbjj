"""Conexao e esquema do SQLite.

Sem ORM de proposito: o esquema tem cinco tabelas e cabe na cabeca. O SQL
explicito aqui e mais facil de auditar do que camadas de abstracao, e este
banco guarda dado biometrico.
"""

from __future__ import annotations

import sqlite3
from pathlib import Path

from app import config

ESQUEMA = """
CREATE TABLE IF NOT EXISTS alunos (
  id                   INTEGER PRIMARY KEY AUTOINCREMENT,
  nome                 TEXT NOT NULL,
  telefone             TEXT,
  ativo                INTEGER NOT NULL DEFAULT 1,
  consentimento_em     TEXT,
  consentimento_versao TEXT,
  criado_em            TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS faces (
  id              INTEGER PRIMARY KEY AUTOINCREMENT,
  aluno_id        INTEGER NOT NULL REFERENCES alunos(id) ON DELETE CASCADE,
  caminho_recorte TEXT NOT NULL,
  vetor           BLOB NOT NULL,
  modelo          TEXT NOT NULL,
  criado_em       TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS presencas (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  id_evento     TEXT NOT NULL UNIQUE,
  aluno_id      INTEGER NOT NULL REFERENCES alunos(id) ON DELETE CASCADE,
  registrado_em TEXT NOT NULL,
  confianca     REAL,
  origem        TEXT NOT NULL CHECK (origem IN ('facial', 'manual')),
  observacao    TEXT
);

CREATE TABLE IF NOT EXISTS outbox (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  id_evento    TEXT NOT NULL UNIQUE,
  payload_json TEXT NOT NULL,
  criado_em    TEXT NOT NULL,
  enviado_em   TEXT,
  tentativas   INTEGER NOT NULL DEFAULT 0,
  ultimo_erro  TEXT
);

CREATE TABLE IF NOT EXISTS nao_identificados (
  id              INTEGER PRIMARY KEY AUTOINCREMENT,
  caminho_recorte TEXT NOT NULL,
  visto_em        TEXT NOT NULL,
  resolvido       INTEGER NOT NULL DEFAULT 0
);

CREATE INDEX IF NOT EXISTS ix_presencas_aluno_data ON presencas(aluno_id, registrado_em);
CREATE INDEX IF NOT EXISTS ix_presencas_data       ON presencas(registrado_em);
CREATE INDEX IF NOT EXISTS ix_faces_aluno          ON faces(aluno_id);
CREATE INDEX IF NOT EXISTS ix_outbox_pendente      ON outbox(enviado_em);
"""


def conectar(caminho: str | Path | None = None) -> sqlite3.Connection:
    """Abre uma conexao com as travas de integridade ligadas.

    `check_same_thread=False` porque o motor de reconhecimento roda numa thread
    e o servidor web em outra; o acesso e serializado pelo proprio sqlite3.
    """
    alvo = caminho if caminho is not None else config.CAMINHO_BANCO
    if alvo != ":memory:":
        Path(alvo).parent.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(alvo, check_same_thread=False, isolation_level=None)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys = ON")
    if alvo != ":memory:":
        conn.execute("PRAGMA journal_mode = WAL")
    conn.execute("PRAGMA busy_timeout = 5000")
    return conn


def criar_esquema(conn: sqlite3.Connection) -> None:
    """Cria tabelas e indices que ainda nao existem. Idempotente."""
    conn.executescript(ESQUEMA)


def abrir_e_preparar(caminho: str | Path | None = None) -> sqlite3.Connection:
    """Atalho usado pela aplicacao: garante diretorios, conecta e migra."""
    config.garantir_diretorios()
    conn = conectar(caminho)
    criar_esquema(conn)
    return conn
