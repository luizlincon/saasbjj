"""Banco da VPS: so vetores e recortes, sempre ligados ao UUID do aluno.

Nao existe tabela de alunos nem coluna de nome: a VPS nao sabe quem e a pessoa,
so qual UUID do portal ela parece ser. Vazar este banco entrega rostos, nunca
nomes.

O recorte alinhado vai para o disco (`config.DIR_FACES`) com nome aleatorio,
sem o UUID no nome do arquivo; o banco guarda o caminho relativo.
"""

from __future__ import annotations

import sqlite3
import uuid
from datetime import datetime
from pathlib import Path

import cv2
import numpy as np

from app import config
from app.vps.tokens import ACADEMIA_PADRAO

ESQUEMA = """
CREATE TABLE IF NOT EXISTS rostos (
  id              INTEGER PRIMARY KEY AUTOINCREMENT,
  aluno_id        TEXT NOT NULL,
  academia_id     TEXT NOT NULL DEFAULT '00000000000000000000000000000001',
  caminho_recorte TEXT NOT NULL,
  vetor           BLOB NOT NULL,
  modelo          TEXT NOT NULL,
  criado_em       TEXT NOT NULL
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

-- Pessoas que passaram pela camera sem ser reconhecidas (visitante, pai, crianca sem cadastro). Guardadas por
-- poucas horas so para a equipe conferir e cadastrar; `desconhecidos.py` apaga tudo depois do prazo.
CREATE TABLE IF NOT EXISTS desconhecidos (
  id          TEXT PRIMARY KEY,
  caminho     TEXT NOT NULL,
  vetor       BLOB NOT NULL,
  modelo      TEXT NOT NULL,
  primeiro_em TEXT NOT NULL,
  ultimo_em   TEXT NOT NULL,
  vezes       INTEGER NOT NULL DEFAULT 1,
  terminal    TEXT,
  academia_id TEXT NOT NULL DEFAULT '00000000000000000000000000000001'
);

CREATE INDEX IF NOT EXISTS ix_rostos_aluno    ON rostos(aluno_id);
CREATE INDEX IF NOT EXISTS ix_rostos_modelo   ON rostos(modelo);
CREATE INDEX IF NOT EXISTS ix_outbox_pendente ON outbox(enviado_em);
CREATE INDEX IF NOT EXISTS ix_desconhecidos_primeiro ON desconhecidos(primeiro_em);
"""


def vetor_para_blob(vetor: np.ndarray) -> bytes:
    return np.asarray(vetor, dtype=np.float32).tobytes()


def blob_para_vetor(blob: bytes) -> np.ndarray:
    return np.frombuffer(blob, dtype=np.float32)


def _colunas(conn: sqlite3.Connection, tabela: str) -> set[str]:
    return {linha["name"] for linha in conn.execute(f"PRAGMA table_info({tabela})")}


def criar_esquema(conn: sqlite3.Connection) -> None:
    """Cria tabelas e indices que ainda nao existem. Idempotente.

    Bancos criados antes do SaaS multi-academia ganham a coluna `academia_id` (tudo o que ja existe vira da academia nº 1).
    """
    conn.executescript(ESQUEMA)
    for tabela in ("rostos", "desconhecidos"):
        if "academia_id" not in _colunas(conn, tabela):
            conn.execute(
                f"ALTER TABLE {tabela} ADD COLUMN academia_id TEXT NOT NULL DEFAULT '{ACADEMIA_PADRAO}'"
            )
    conn.execute("CREATE INDEX IF NOT EXISTS ix_rostos_academia ON rostos(academia_id)")
    conn.execute("CREATE INDEX IF NOT EXISTS ix_desconhecidos_academia ON desconhecidos(academia_id)")


def adicionar_rosto(
    conn: sqlite3.Connection,
    aluno_id: str,
    recorte: np.ndarray,
    vetor: np.ndarray,
    modelo: str,
    quando: datetime,
    academia_id: str = ACADEMIA_PADRAO,
) -> str:
    """Grava o recorte em disco e o vetor no banco. Devolve o nome do arquivo."""
    pasta = Path(config.DIR_FACES)
    pasta.mkdir(parents=True, exist_ok=True)
    nome_arquivo = f"{uuid.uuid4().hex}.jpg"
    destino = pasta / nome_arquivo
    if not cv2.imwrite(str(destino), recorte):
        raise OSError("nao foi possivel gravar o recorte do rosto")
    try:
        conn.execute(
            "INSERT INTO rostos (aluno_id, academia_id, caminho_recorte, vetor, modelo, criado_em)"
            " VALUES (?, ?, ?, ?, ?, ?)",
            (aluno_id, academia_id, nome_arquivo, vetor_para_blob(vetor), modelo, quando.isoformat()),
        )
    except Exception:
        destino.unlink(missing_ok=True)
        raise
    return nome_arquivo


def podar_rostos(conn: sqlite3.Connection, aluno_id: str, maximo: int) -> int:
    """Mantem so os `maximo` rostos mais recentes do aluno; apaga os mais antigos (arquivo e linha).

    Devolve quantos removeu. Arquivos primeiro, como em `excluir_biometria`.
    """
    linhas = list(
        conn.execute("SELECT id, caminho_recorte FROM rostos WHERE aluno_id = ? ORDER BY id DESC", (aluno_id,))
    )
    excedentes = linhas[max(1, maximo):]
    pasta = Path(config.DIR_FACES)
    for linha in excedentes:
        (pasta / linha["caminho_recorte"]).unlink(missing_ok=True)
    for linha in excedentes:
        conn.execute("DELETE FROM rostos WHERE id = ?", (linha["id"],))
    return len(excedentes)


def carregar_catalogo(
    conn: sqlite3.Connection, modelo: str, academia_id: str | None = None
) -> list[tuple[str, np.ndarray]]:
    """Os vetores comparaveis, como `(aluno_id, vetor)`. Com `academia_id`, so os daquela academia.

    Filtrar por modelo nao e detalhe: vetor de outro modelo vive num espaco
    diferente e compara-lo produziria pontuacoes sem sentido.
    """
    if academia_id is None:
        linhas = conn.execute("SELECT aluno_id, vetor FROM rostos WHERE modelo = ? ORDER BY id", (modelo,))
    else:
        linhas = conn.execute(
            "SELECT aluno_id, vetor FROM rostos WHERE modelo = ? AND academia_id = ? ORDER BY id", (modelo, academia_id)
        )
    return [(linha["aluno_id"], blob_para_vetor(linha["vetor"])) for linha in linhas]


def carregar_catalogos(conn: sqlite3.Connection, modelo: str) -> dict[str, list[tuple[str, np.ndarray]]]:
    """Os vetores comparaveis separados por academia: `{academia_id: [(aluno_id, vetor), ...]}`."""
    catalogos: dict[str, list[tuple[str, np.ndarray]]] = {}
    linhas = conn.execute("SELECT aluno_id, academia_id, vetor FROM rostos WHERE modelo = ? ORDER BY id", (modelo,))
    for linha in linhas:
        catalogos.setdefault(linha["academia_id"], []).append((linha["aluno_id"], blob_para_vetor(linha["vetor"])))
    return catalogos


def contar_rostos(conn: sqlite3.Connection, aluno_id: str | None = None) -> int:
    if aluno_id is None:
        return conn.execute("SELECT COUNT(*) c FROM rostos").fetchone()["c"]
    return conn.execute("SELECT COUNT(*) c FROM rostos WHERE aluno_id = ?", (aluno_id,)).fetchone()["c"]


def contar_alunos(conn: sqlite3.Connection) -> int:
    return conn.execute("SELECT COUNT(DISTINCT aluno_id) c FROM rostos").fetchone()["c"]


def excluir_biometria(conn: sqlite3.Connection, aluno_id: str, academia_id: str = ACADEMIA_PADRAO) -> int:
    """Apaga recortes e vetores do aluno. Devolve quantos rostos removeu.

    Os arquivos saem primeiro: se algo falhar no meio, as linhas continuam e a
    exclusao pode ser repetida, em vez de sobrar recorte orfao sem registro.
    """
    linhas = list(
        conn.execute("SELECT caminho_recorte FROM rostos WHERE aluno_id = ? AND academia_id = ?", (aluno_id, academia_id))
    )
    pasta = Path(config.DIR_FACES)
    for linha in linhas:
        (pasta / linha["caminho_recorte"]).unlink(missing_ok=True)
    conn.execute("DELETE FROM rostos WHERE aluno_id = ? AND academia_id = ?", (aluno_id, academia_id))
    return len(linhas)
