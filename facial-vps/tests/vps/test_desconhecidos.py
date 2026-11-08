from datetime import datetime, timedelta, timezone

import numpy as np
import pytest

from app import config, db
from app.vps import banco, desconhecidos
from tests.vps.fakes import v

MODELO = "falso"
FOTO = np.full((120, 100, 3), 90, np.uint8)


@pytest.fixture
def conn(tmp_path, monkeypatch):
    monkeypatch.setattr(desconhecidos.config, "DIR_NAO_IDENTIFICADOS", tmp_path / "nao")
    c = db.conectar(":memory:")
    banco.criar_esquema(c)
    yield c
    c.close()


def arquivos(tmp_path):
    pasta = tmp_path / "nao"
    return sorted(p.name for p in pasta.glob("*.jpg")) if pasta.exists() else []


def test_registrar_guarda_foto_e_linha(conn, tmp_path):
    id_, novo = desconhecidos.registrar(conn, FOTO, v(1, 0, 0), MODELO, "t1")
    assert novo and id_
    assert arquivos(tmp_path) == [f"{id_}.jpg"]
    lista = desconhecidos.listar(conn)
    assert [i["id"] for i in lista] == [id_] and lista[0]["vezes"] == 1


def test_listar_nao_expoe_vetor_nem_caminho(conn):
    desconhecidos.registrar(conn, FOTO, v(1, 0, 0), MODELO, "t1")
    assert set(desconhecidos.listar(conn)[0]) == {"id", "primeiro_em", "ultimo_em", "vezes"}


def test_mesma_pessoa_soma_uma_vez_e_nao_duplica_a_foto(conn, tmp_path):
    id1, novo1 = desconhecidos.registrar(conn, FOTO, v(1, 0, 0), MODELO, "t1")
    id2, novo2 = desconhecidos.registrar(conn, FOTO, v(1, 0.05, 0), MODELO, "t1")  # quase o mesmo rosto
    assert novo1 and not novo2 and id1 == id2
    assert desconhecidos.listar(conn)[0]["vezes"] == 2
    assert len(arquivos(tmp_path)) == 1


def test_pessoa_diferente_vira_outro_registro(conn, tmp_path):
    a, _ = desconhecidos.registrar(conn, FOTO, v(1, 0, 0), MODELO, "t1")
    b, novo = desconhecidos.registrar(conn, FOTO, v(0, 1, 0), MODELO, "t1")
    assert novo and a != b
    assert len(arquivos(tmp_path)) == 2


def test_teto_de_pessoas_guardadas(conn, tmp_path, monkeypatch):
    monkeypatch.setattr(config, "NAO_IDENTIFICADOS_MAX", 1)
    desconhecidos.registrar(conn, FOTO, v(1, 0, 0), MODELO, "t1")
    id_, novo = desconhecidos.registrar(conn, FOTO, v(0, 1, 0), MODELO, "t1")
    assert id_ is None and not novo
    assert len(arquivos(tmp_path)) == 1


def test_caminho_da_foto_existe_ou_none(conn):
    id_, _ = desconhecidos.registrar(conn, FOTO, v(1, 0, 0), MODELO, "t1")
    assert desconhecidos.caminho_da_foto(conn, id_).exists()
    assert desconhecidos.caminho_da_foto(conn, "naoexiste") is None


def test_excluir_apaga_arquivo_e_linha(conn, tmp_path):
    id_, _ = desconhecidos.registrar(conn, FOTO, v(1, 0, 0), MODELO, "t1")
    assert desconhecidos.excluir(conn, id_) is True
    assert desconhecidos.listar(conn) == [] and arquivos(tmp_path) == []
    assert desconhecidos.excluir(conn, id_) is False


def test_purgar_apaga_so_o_que_passou_do_prazo_contado_do_primeiro_registro(conn, tmp_path, monkeypatch):
    monkeypatch.setattr(config, "RETENCAO_NAO_IDENTIFICADOS_HORAS", 24)
    agora = datetime(2026, 11, 8, 12, tzinfo=timezone.utc)
    velho, _ = desconhecidos.registrar(conn, FOTO, v(1, 0, 0), MODELO, "t1", quando=agora - timedelta(hours=25))
    novo, _ = desconhecidos.registrar(conn, FOTO, v(0, 1, 0), MODELO, "t1", quando=agora - timedelta(hours=2))
    # o velho foi visto de novo agora, mas o prazo conta do PRIMEIRO registro
    desconhecidos.registrar(conn, FOTO, v(1, 0, 0), MODELO, "t1", quando=agora)
    assert desconhecidos.purgar(conn, agora) == 1
    assert [i["id"] for i in desconhecidos.listar(conn)] == [novo]
    assert arquivos(tmp_path) == [f"{novo}.jpg"]
    assert velho not in arquivos(tmp_path)


def test_desfazer_tira_uma_contagem_e_apaga_quando_era_a_unica(conn, tmp_path):
    id_, _ = desconhecidos.registrar(conn, FOTO, v(1, 0, 0), MODELO, "t1")
    desconhecidos.registrar(conn, FOTO, v(1, 0, 0), MODELO, "t1")
    desconhecidos.desfazer(conn, id_)
    assert desconhecidos.listar(conn)[0]["vezes"] == 1
    desconhecidos.desfazer(conn, id_)
    assert desconhecidos.listar(conn) == [] and arquivos(tmp_path) == []
    desconhecidos.desfazer(conn, id_)  # repetir nao quebra


def test_recortar_rosto_fica_dentro_da_imagem_e_vazio_vira_none():
    frame = np.zeros((100, 200, 3), np.uint8)
    recorte = desconhecidos.recortar_rosto(frame, (10, 10, 60, 70))
    assert recorte is not None and recorte.shape[0] <= 100 and recorte.shape[1] <= 200
    perto_da_borda = desconhecidos.recortar_rosto(frame, (150, 50, 260, 140))
    assert perto_da_borda is not None and perto_da_borda.shape[1] <= 50 + 39  # nao passa da largura 200
    assert desconhecidos.recortar_rosto(frame, (300, 300, 340, 340)) is None  # fora da imagem
