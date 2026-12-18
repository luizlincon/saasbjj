"""Pessoas que passaram pela camera sem ser reconhecidas, guardadas por poucas horas.

Visitante, pai, crianca ainda sem cadastro: o terminal nao sabe quem e. A equipe precisa conferir quem
passou e, se for aluno, cadastrar o rosto. Por isso a foto recortada e guardada, MAS:

- so o rosto (recorte), nunca o quadro inteiro;
- por tempo curto (`RETENCAO_NAO_IDENTIFICADOS_HORAS`, 24 h), contado do primeiro registro: o que passa do prazo
  e apagado do disco e do banco, mesmo que a pessoa volte (volta como um registro novo);
- a mesma pessoa vista varias vezes conta uma vez a mais, nao vira varias fotos;
- se a pessoa for reconhecida depois (a crianca virou o rosto), o registro dela como desconhecida e desfeito;
- teto de pessoas guardadas ao mesmo tempo.

E dado biometrico de gente que NAO deu consentimento: a academia deve avisar na entrada que o ambiente tem
reconhecimento facial e que rostos nao reconhecidos ficam guardados por ate 24 h.
"""

from __future__ import annotations

import sqlite3
import uuid
from datetime import datetime, timedelta, timezone
from pathlib import Path

import cv2
import numpy as np

from app import config
from app.vps.banco import blob_para_vetor, vetor_para_blob
from app.vps.tokens import ACADEMIA_PADRAO


def _agora_utc() -> datetime:
    return datetime.now(timezone.utc)


def recortar_rosto(frame: np.ndarray, bbox: tuple[int, int, int, int], margem: float = 0.35) -> np.ndarray | None:
    """Recorte do rosto com uma margem, dentro dos limites da imagem. None se ficar vazio."""
    altura, largura = frame.shape[:2]
    x1, y1, x2, y2 = bbox
    mx, my = int((x2 - x1) * margem), int((y2 - y1) * margem)
    x1, y1 = max(0, x1 - mx), max(0, y1 - my)
    x2, y2 = min(largura, x2 + mx), min(altura, y2 + my)
    if x2 <= x1 or y2 <= y1:
        return None
    return frame[y1:y2, x1:x2].copy()


def registrar(
    conn: sqlite3.Connection,
    recorte: np.ndarray,
    vetor: np.ndarray,
    modelo: str,
    terminal: str,
    quando: datetime | None = None,
    academia_id: str = ACADEMIA_PADRAO,
) -> tuple[str | None, bool]:
    """Guarda (ou soma) uma pessoa nao identificada. Devolve `(id, novo)`.

    `id` e None quando o teto de pessoas da ACADEMIA foi atingido e esta e uma pessoa nova (nao guarda).
    A comparacao e o teto valem so dentro da academia: ninguem aparece na lista de outra academia.
    """
    quando = (quando or _agora_utc()).astimezone(timezone.utc)
    agora_iso = quando.isoformat()

    melhor_id, melhor_sim = None, -1.0
    for linha in conn.execute(
        "SELECT id, vetor FROM desconhecidos WHERE modelo = ? AND academia_id = ?", (modelo, academia_id)
    ):
        sim = float(np.dot(vetor, blob_para_vetor(linha["vetor"])))
        if sim > melhor_sim:
            melhor_id, melhor_sim = linha["id"], sim

    if melhor_id is not None and melhor_sim >= config.SIMILARIDADE_MESMO_DESCONHECIDO:
        conn.execute(
            "UPDATE desconhecidos SET vezes = vezes + 1, ultimo_em = ? WHERE id = ?",
            (agora_iso, melhor_id),
        )
        return melhor_id, False

    total = conn.execute("SELECT COUNT(*) c FROM desconhecidos WHERE academia_id = ?", (academia_id,)).fetchone()["c"]
    if total >= config.NAO_IDENTIFICADOS_MAX:
        return None, False

    pasta = Path(config.DIR_NAO_IDENTIFICADOS)
    pasta.mkdir(parents=True, exist_ok=True)
    id_ = uuid.uuid4().hex
    nome = f"{id_}.jpg"
    if not cv2.imwrite(str(pasta / nome), recorte, [cv2.IMWRITE_JPEG_QUALITY, 85]):
        raise OSError("nao foi possivel gravar a foto do nao identificado")
    try:
        conn.execute(
            "INSERT INTO desconhecidos (id, caminho, vetor, modelo, primeiro_em, ultimo_em, vezes, terminal, academia_id)"
            " VALUES (?, ?, ?, ?, ?, ?, 1, ?, ?)",
            (id_, nome, vetor_para_blob(vetor), modelo, agora_iso, agora_iso, terminal, academia_id),
        )
    except Exception:
        (pasta / nome).unlink(missing_ok=True)
        raise
    return id_, True


def desfazer(conn: sqlite3.Connection, id_: str) -> None:
    """A pessoa foi reconhecida depois: tira uma contagem; se era a unica, apaga o registro e a foto."""
    linha = conn.execute("SELECT vezes FROM desconhecidos WHERE id = ?", (id_,)).fetchone()
    if linha is None:
        return
    if linha["vezes"] > 1:
        conn.execute("UPDATE desconhecidos SET vezes = vezes - 1 WHERE id = ?", (id_,))
    else:
        excluir(conn, id_)


def listar(conn: sqlite3.Connection, academia_id: str = ACADEMIA_PADRAO) -> list[dict]:
    """Do mais recente para o mais antigo. Sem vetor e sem caminho: so o que a tela precisa."""
    linhas = conn.execute(
        "SELECT id, primeiro_em, ultimo_em, vezes FROM desconhecidos WHERE academia_id = ? ORDER BY ultimo_em DESC",
        (academia_id,),
    )
    return [
        {"id": l["id"], "primeiro_em": l["primeiro_em"], "ultimo_em": l["ultimo_em"], "vezes": l["vezes"]} for l in linhas
    ]


def caminho_da_foto(conn: sqlite3.Connection, id_: str, academia_id: str = ACADEMIA_PADRAO) -> Path | None:
    linha = conn.execute(
        "SELECT caminho FROM desconhecidos WHERE id = ? AND academia_id = ?", (id_, academia_id)
    ).fetchone()
    if linha is None:
        return None
    caminho = Path(config.DIR_NAO_IDENTIFICADOS) / linha["caminho"]
    return caminho if caminho.exists() else None


def excluir(conn: sqlite3.Connection, id_: str, academia_id: str | None = None) -> bool:
    """Apaga um registro. Com `academia_id`, so se ele for daquela academia (a API sempre passa)."""
    if academia_id is None:
        linha = conn.execute("SELECT caminho FROM desconhecidos WHERE id = ?", (id_,)).fetchone()
    else:
        linha = conn.execute(
            "SELECT caminho FROM desconhecidos WHERE id = ? AND academia_id = ?", (id_, academia_id)
        ).fetchone()
    if linha is None:
        return False
    # O arquivo sai primeiro: se algo falhar no meio, a linha continua e a exclusao pode ser repetida.
    (Path(config.DIR_NAO_IDENTIFICADOS) / linha["caminho"]).unlink(missing_ok=True)
    conn.execute("DELETE FROM desconhecidos WHERE id = ?", (id_,))
    return True


def purgar(conn: sqlite3.Connection, agora: datetime | None = None) -> int:
    """Apaga o que passou do prazo de retencao (contado do primeiro registro). Devolve quantos."""
    agora = (agora or _agora_utc()).astimezone(timezone.utc)
    limite = (agora - timedelta(hours=config.RETENCAO_NAO_IDENTIFICADOS_HORAS)).isoformat()
    ids = [l["id"] for l in conn.execute("SELECT id FROM desconhecidos WHERE primeiro_em < ?", (limite,))]
    for id_ in ids:
        excluir(conn, id_)
    return len(ids)
