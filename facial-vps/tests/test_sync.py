import json

import pytest

from app import db, sync


@pytest.fixture
def conn():
    c = db.conectar(":memory:")
    db.criar_esquema(c)
    yield c
    c.close()


def test_enfileira_e_lista_pendente(conn):
    sync.enfileirar(conn, "evt-1", {"nome": "Luis"}, "2026-07-31T10:00:00-03:00")
    pend = sync.pendentes(conn)
    assert len(pend) == 1
    assert json.loads(pend[0]["payload_json"])["nome"] == "Luis"


def test_mesmo_id_evento_nao_duplica(conn):
    """Idempotencia na origem: reenviar o mesmo evento nao cria linha nova."""
    sync.enfileirar(conn, "evt-1", {"n": 1}, "2026-07-31T10:00:00-03:00")
    sync.enfileirar(conn, "evt-1", {"n": 2}, "2026-07-31T10:00:00-03:00")
    assert len(sync.pendentes(conn)) == 1


def test_enviado_sai_da_fila(conn):
    sync.enfileirar(conn, "evt-1", {}, "2026-07-31T10:00:00-03:00")
    sync.marcar_enviado(conn, "evt-1", "2026-07-31T10:05:00-03:00")
    assert sync.pendentes(conn) == []


def test_falha_conta_tentativa_e_mantem_na_fila(conn):
    sync.enfileirar(conn, "evt-1", {}, "2026-07-31T10:00:00-03:00")
    sync.registrar_falha(conn, "evt-1", "timeout")
    pend = sync.pendentes(conn)
    assert len(pend) == 1
    assert pend[0]["tentativas"] == 1
    assert pend[0]["ultimo_erro"] == "timeout"


def test_drenar_sem_url_nao_envia_nada(conn):
    """Estado padrao da v1: o site ainda nao existe, a fila so acumula."""
    sync.enfileirar(conn, "evt-1", {}, "2026-07-31T10:00:00-03:00")
    assert sync.drenar(conn, url=None) == 0
    assert len(sync.pendentes(conn)) == 1


def test_drenar_com_url_usa_a_funcao_de_envio(conn):
    sync.enfileirar(conn, "evt-1", {"n": 1}, "2026-07-31T10:00:00-03:00")
    enviados = []
    assert sync.drenar(conn, url="http://exemplo/api", enviar_fn=lambda u, p: enviados.append((u, p))) == 1
    assert enviados == [("http://exemplo/api", {"n": 1})]
    assert sync.pendentes(conn) == []


def test_queda_de_rede_mantem_o_evento_para_a_proxima_tentativa(conn):
    sync.enfileirar(conn, "evt-1", {"n": 1}, "2026-07-31T10:00:00-03:00")

    def cai(url, payload):
        raise OSError("sem rede")

    assert sync.drenar(conn, url="http://exemplo/api", enviar_fn=cai) == 0
    pend = sync.pendentes(conn)
    assert len(pend) == 1
    assert pend[0]["tentativas"] == 1
    assert "sem rede" in pend[0]["ultimo_erro"]


def test_contagem_de_pendentes(conn):
    for i in range(3):
        sync.enfileirar(conn, f"evt-{i}", {}, "2026-07-31T10:00:00-03:00")
    sync.marcar_enviado(conn, "evt-0", "2026-07-31T10:05:00-03:00")
    assert sync.total_pendentes(conn) == 2
