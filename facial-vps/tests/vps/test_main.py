import threading

import pytest
from fastapi import FastAPI

from app import db, sync
from app.vps import __main__ as entrada
from app.vps import banco
from app.vps.servico import Servico
from tests.vps.fakes import ReconhecedorFalso


@pytest.fixture
def conn(tmp_path, monkeypatch):
    monkeypatch.setattr(banco.config, "DIR_FACES", tmp_path)
    c = db.conectar(":memory:")
    banco.criar_esquema(c)
    yield c
    c.close()


def test_sem_segredos_recusa_subir(conn):
    for site, terminal in ((None, "t"), ("s", None), (None, None), ("", "t")):
        with pytest.raises(entrada.ConfiguracaoInvalida) as erro:
            entrada.montar_servico(site, terminal, None, ReconhecedorFalso(), conn)
        assert "SEGREDO_" in str(erro.value)


def test_mensagem_diz_quais_segredos_faltam(conn):
    with pytest.raises(entrada.ConfiguracaoInvalida) as erro:
        entrada.montar_servico("s", None, None, ReconhecedorFalso(), conn)
    assert "SEGREDO_TERMINAL" in str(erro.value)
    assert "SEGREDO_SITE" not in str(erro.value)


def test_com_segredos_monta_api(conn):
    api, servico = entrada.montar_servico("site", "terminal", None, ReconhecedorFalso(), conn)
    assert isinstance(api, FastAPI)
    assert isinstance(servico, Servico)
    assert api.state.servico is servico


def test_montar_servico_repassa_as_origens_permitidas_ao_cors(conn):
    from fastapi.testclient import TestClient

    api, _ = entrada.montar_servico(
        "site", "terminal", None, ReconhecedorFalso(), conn, origens_permitidas=("https://app.exemplo.com.br",)
    )
    r = TestClient(api).options(
        "/v1/reconhecer",
        headers={"Origin": "https://app.exemplo.com.br", "Access-Control-Request-Method": "POST"},
    )
    assert r.headers["access-control-allow-origin"] == "https://app.exemplo.com.br"


def test_sem_url_do_portal_a_confirmacao_vai_para_a_fila(conn):
    """URL_SITE_MATCH ausente nao derruba o servico: a fila so acumula."""
    _, servico = entrada.montar_servico("site", "terminal", None, ReconhecedorFalso(), conn)
    with pytest.raises(OSError):
        servico._enviar_match({"idEvento": "x"})


def test_com_url_o_envio_usa_o_segredo_do_site(conn, monkeypatch):
    chamadas = []
    monkeypatch.setattr(
        entrada.site_cliente,
        "enviar_match",
        lambda url, segredo, payload, timeout=5.0: chamadas.append((url, segredo, payload)) or {"status": "ok"},
    )
    _, servico = entrada.montar_servico("site", "terminal", "http://127.0.0.1:3100/m", ReconhecedorFalso(), conn)
    assert servico._enviar_match({"a": 1}) == {"status": "ok"}
    assert chamadas == [("http://127.0.0.1:3100/m", "site", {"a": 1})]


def test_main_sem_segredos_sai_com_codigo_2_sem_carregar_nada(monkeypatch, capsys):
    monkeypatch.setattr(entrada.config, "SEGREDO_SITE", None)
    monkeypatch.setattr(entrada.config, "SEGREDO_TERMINAL", None)

    def nao_deve_chamar(*a, **k):
        raise AssertionError("tentou carregar modelo/banco/rede antes de validar segredos")

    monkeypatch.setattr(entrada, "ArcFaceReconhecedor", nao_deve_chamar)
    monkeypatch.setattr(entrada.db, "conectar", nao_deve_chamar)
    monkeypatch.setattr(entrada.uvicorn, "run", nao_deve_chamar)

    assert entrada.main() == 2
    assert "SEGREDO_SITE" in capsys.readouterr().err


def test_laco_de_drenagem_reenvia_a_fila_e_para_com_o_evento(conn):
    sync.enfileirar(conn, "evt-1", {"n": 1}, "2026-11-02T10:00:00-03:00")
    enviados = []
    parar = threading.Event()

    def enviar(url, payload):
        enviados.append((url, payload))
        parar.set()  # uma volta basta

    entrada.laco_drenagem(conn, "http://exemplo/m", enviar, intervalo=0.01, parar=parar)

    assert enviados == [("http://exemplo/m", {"n": 1})]
    assert sync.total_pendentes(conn) == 0


def test_laco_de_drenagem_sobrevive_a_falha(conn):
    sync.enfileirar(conn, "evt-1", {}, "2026-11-02T10:00:00-03:00")
    parar = threading.Event()
    tentativas = []

    def enviar(url, payload):
        tentativas.append(1)
        if len(tentativas) >= 2:
            parar.set()
        raise OSError("sem rede")

    entrada.laco_drenagem(conn, "http://exemplo/m", enviar, intervalo=0.01, parar=parar)
    assert len(tentativas) >= 2
    assert sync.total_pendentes(conn) == 1
