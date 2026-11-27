"""Entrada do servico: `python -m app.vps`.

Sobe a API (uvicorn, UM unico processo: o voto de frames vive em memoria) e uma
thread que, a cada 60 s, tenta reenviar ao portal as confirmacoes que ficaram
na fila quando ele estava fora do ar.

Os segredos so vem de variavel de ambiente. Sem eles o servico nao sobe (codigo
de saida 2), e isso e checado ANTES de carregar modelo ou abrir banco, para a
mensagem aparecer na hora e nao depois de segundos de carga.
"""

from __future__ import annotations

import logging
import sys
import threading
from typing import Callable

import uvicorn
from fastapi import FastAPI

from app import config, db, sync
from app.reconhecimento import Reconhecedor
from app.vps.detector import ArcFaceMulti
from app.vps import banco, site_cliente
from app.vps.api import criar_api
from app.vps.servico import Servico

INTERVALO_DRENAGEM = 60.0


class ConfiguracaoInvalida(Exception):
    """Faltou algo obrigatorio no ambiente. A mensagem diz o que."""


def validar_segredos(segredo_site: str | None, segredo_terminal: str | None) -> None:
    faltando = [
        nome
        for nome, valor in (("SEGREDO_SITE", segredo_site), ("SEGREDO_TERMINAL", segredo_terminal))
        if not valor
    ]
    if faltando:
        raise ConfiguracaoInvalida(
            "variavel(is) de ambiente obrigatoria(s) ausente(s): " + ", ".join(faltando)
        )


def montar_servico(
    segredo_site: str | None,
    segredo_terminal: str | None,
    url_site_match: str | None,
    reconhecedor: Reconhecedor,
    conn,
    origens_permitidas: tuple[str, ...] = (),
) -> tuple[FastAPI, Servico]:
    """Liga as pecas. Pura: nao abre rede, camera nem carrega modelo."""
    validar_segredos(segredo_site, segredo_terminal)

    def enviar_match(payload: dict) -> dict:
        if not url_site_match:
            # Sem URL a confirmacao vai para a fila e fica esperando.
            raise OSError("URL_SITE_MATCH nao configurada")
        return site_cliente.enviar_match(url_site_match, segredo_site, payload)

    servico = Servico(lambda: conn, reconhecedor, enviar_match)
    return criar_api(servico, segredo_site, segredo_terminal, origens_permitidas=origens_permitidas), servico


def laco_drenagem(
    conn,
    url: str | None,
    enviar_fn: Callable[[str, dict], None],
    intervalo: float,
    parar: threading.Event,
) -> None:
    """Reenvia a fila de tempos em tempos, ate `parar` ser acionado."""
    while not parar.is_set():
        try:
            sync.drenar(conn, url=url, enviar_fn=enviar_fn)
        except Exception:  # noqa: BLE001 - drenar nunca derruba o servico
            pass
        parar.wait(intervalo)


def laco_limpeza(servico, intervalo: float, parar: threading.Event) -> None:
    """Apaga as fotos de nao identificados que passaram do prazo, de tempos em tempos."""
    while not parar.is_set():
        try:
            servico.purgar_desconhecidos()
        except Exception:  # noqa: BLE001 - limpeza nunca derruba o servico
            pass
        parar.wait(intervalo)


def configurar_log_calibracao() -> None:
    """Deixa as linhas JSON de calibracao (`facial_vps.calibracao`) irem para stderr/journald."""
    log = logging.getLogger("facial_vps")
    if config.LOG_CALIBRACAO and not log.handlers:
        handler = logging.StreamHandler()
        handler.setFormatter(logging.Formatter("%(message)s"))
        log.addHandler(handler)
        log.setLevel(logging.INFO)
        log.propagate = False


def main() -> int:
    configurar_log_calibracao()
    try:
        validar_segredos(config.SEGREDO_SITE, config.SEGREDO_TERMINAL)
    except ConfiguracaoInvalida as erro:
        print(f"facial-vps: {erro}", file=sys.stderr)
        return 2

    # Esquema proprio da VPS (sem a tabela de alunos do totem: nada de nomes aqui).
    config.garantir_diretorios()
    conn = db.conectar()
    banco.criar_esquema(conn)

    reconhecedor = ArcFaceMulti()
    reconhecedor.carregar()  # carga antes de aceitar trafego, nao no primeiro quadro

    api, servico = montar_servico(
        config.SEGREDO_SITE, config.SEGREDO_TERMINAL, config.URL_SITE_MATCH, reconhecedor, conn,
        origens_permitidas=config.ORIGENS_PERMITIDAS,
    )
    print(f"facial-vps: {servico.recarregar()} rosto(s) no catalogo ({reconhecedor.nome_modelo})")

    parar = threading.Event()
    threading.Thread(target=laco_limpeza, args=(servico, 600.0, parar), name="limpeza", daemon=True).start()
    if config.URL_SITE_MATCH:
        # Conexao propria: a drenagem espera a rede e nao pode segurar a do servico.
        conn_fila = db.conectar()
        segredo_site = config.SEGREDO_SITE
        threading.Thread(
            target=laco_drenagem,
            args=(
                conn_fila,
                config.URL_SITE_MATCH,
                lambda url, payload: site_cliente.enviar_match(url, segredo_site, payload),
                INTERVALO_DRENAGEM,
                parar,
            ),
            name="drenagem",
            daemon=True,
        ).start()

    try:
        uvicorn.run(api, host=config.HOST, port=config.PORTA, log_level="info")
    finally:
        parar.set()
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
