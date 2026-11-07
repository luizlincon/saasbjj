"""Fila de saida (outbox) para o site que ainda nao existe.

Toda presenca gravada tambem entra aqui. Enquanto `SYNC_URL` for None a fila
apenas acumula — e isso e o estado normal da v1.

O padrao outbox resolve o problema real de uma academia: a internet cai, o
roteador reinicia, o site sai do ar para manutencao. Nada disso pode impedir um
aluno de bater presenca. A fila acumula e drena sozinha depois.

Cada evento carrega um `id_evento` (UUID) fixo. E isso que torna o reenvio
seguro: o site pode receber o mesmo evento duas vezes e deve ignorar o
segundo. Essa e a regra a exigir de quem construir o site.
"""

from __future__ import annotations

import json
import sqlite3
from typing import Callable

from app import config


def enfileirar(conn: sqlite3.Connection, id_evento: str, payload: dict, criado_em: str) -> None:
    """Coloca um evento na fila. Repetir o mesmo `id_evento` nao duplica."""
    conn.execute(
        "INSERT OR IGNORE INTO outbox (id_evento, payload_json, criado_em) VALUES (?, ?, ?)",
        (id_evento, json.dumps(payload, ensure_ascii=False), criado_em),
    )


def pendentes(conn: sqlite3.Connection, limite: int = 50) -> list[sqlite3.Row]:
    return list(
        conn.execute(
            "SELECT * FROM outbox WHERE enviado_em IS NULL ORDER BY id LIMIT ?",
            (limite,),
        )
    )


def total_pendentes(conn: sqlite3.Connection) -> int:
    return conn.execute("SELECT COUNT(*) c FROM outbox WHERE enviado_em IS NULL").fetchone()["c"]


def marcar_enviado(conn: sqlite3.Connection, id_evento: str, quando: str) -> None:
    conn.execute("UPDATE outbox SET enviado_em = ? WHERE id_evento = ?", (quando, id_evento))


def registrar_falha(conn: sqlite3.Connection, id_evento: str, erro: str) -> None:
    conn.execute(
        "UPDATE outbox SET tentativas = tentativas + 1, ultimo_erro = ? WHERE id_evento = ?",
        (erro[:500], id_evento),
    )


def enviar_http(url: str, payload: dict) -> None:
    """Envio real, com a stdlib. Levanta excecao se falhar."""
    import urllib.request

    corpo = json.dumps(payload, ensure_ascii=False).encode("utf-8")
    requisicao = urllib.request.Request(
        url, data=corpo, headers={"Content-Type": "application/json"}, method="POST"
    )
    with urllib.request.urlopen(requisicao, timeout=config.SYNC_TIMEOUT_SEGUNDOS) as resposta:
        if resposta.status >= 400:
            raise OSError(f"HTTP {resposta.status}")


def drenar(
    conn: sqlite3.Connection,
    url: str | None = None,
    enviar_fn: Callable[[str, dict], None] | None = None,
    limite: int = 50,
) -> int:
    """Tenta enviar os eventos pendentes. Devolve quantos sairam.

    Sem `url` configurada nao faz nada: a fila fica intacta esperando o site.
    """
    destino = url if url is not None else config.SYNC_URL
    if not destino:
        return 0

    enviar = enviar_fn or enviar_http
    enviados = 0
    for linha in pendentes(conn, limite):
        payload = json.loads(linha["payload_json"])
        try:
            enviar(destino, payload)
        except Exception as erro:  # noqa: BLE001 - qualquer falha volta para a fila
            registrar_falha(conn, linha["id_evento"], str(erro))
            continue
        marcar_enviado(conn, linha["id_evento"], config.agora().isoformat())
        enviados += 1
    return enviados
