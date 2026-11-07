from datetime import datetime
from zoneinfo import ZoneInfo

import numpy as np
import pytest

from app import db
from app.vps import banco

QUANDO = datetime(2026, 11, 2, 19, tzinfo=ZoneInfo("America/Sao_Paulo"))
ALUNO_A = "11111111-1111-4111-8111-111111111111"
ALUNO_B = "22222222-2222-4222-8222-222222222222"


def v(*componentes):
    a = np.array(componentes, dtype=np.float32)
    return a / np.linalg.norm(a)


def recorte():
    return np.full((112, 112, 3), 127, np.uint8)


@pytest.fixture
def conn(tmp_path, monkeypatch):
    monkeypatch.setattr(banco.config, "DIR_FACES", tmp_path / "faces")
    c = db.conectar(":memory:")
    banco.criar_esquema(c)
    yield c
    c.close()


def test_vetor_ida_e_volta_em_float32():
    original = v(1, 2, 3)
    volta = banco.blob_para_vetor(banco.vetor_para_blob(original))
    assert volta.dtype == np.float32
    assert np.allclose(volta, original)


def test_adicionar_e_carregar_catalogo_filtra_por_modelo(conn):
    banco.adicionar_rosto(conn, ALUNO_A, recorte(), v(1, 0, 0), "buffalo_l", QUANDO)
    banco.adicionar_rosto(conn, ALUNO_A, recorte(), v(0.9, 0.1, 0), "buffalo_l", QUANDO)
    banco.adicionar_rosto(conn, ALUNO_B, recorte(), v(0, 1, 0), "outro_modelo", QUANDO)

    catalogo = banco.carregar_catalogo(conn, "buffalo_l")

    assert [aluno for aluno, _ in catalogo] == [ALUNO_A, ALUNO_A]
    assert all(isinstance(vetor, np.ndarray) and vetor.dtype == np.float32 for _, vetor in catalogo)
    assert [a for a, _ in banco.carregar_catalogo(conn, "outro_modelo")] == [ALUNO_B]
    assert banco.carregar_catalogo(conn, "inexistente") == []


def test_adicionar_grava_recorte_em_disco(conn, tmp_path):
    arquivo = banco.adicionar_rosto(conn, ALUNO_A, recorte(), v(1, 0, 0), "m", QUANDO)
    assert (tmp_path / "faces" / arquivo).is_file()
    assert ALUNO_A not in arquivo  # nome de arquivo nao carrega identidade


def test_contar_alunos_conta_distintos(conn):
    assert banco.contar_alunos(conn) == 0
    banco.adicionar_rosto(conn, ALUNO_A, recorte(), v(1, 0, 0), "m", QUANDO)
    banco.adicionar_rosto(conn, ALUNO_A, recorte(), v(1, 1, 0), "m", QUANDO)
    banco.adicionar_rosto(conn, ALUNO_B, recorte(), v(0, 1, 0), "m", QUANDO)
    assert banco.contar_alunos(conn) == 2
    assert banco.contar_rostos(conn) == 3
    assert banco.contar_rostos(conn, ALUNO_A) == 2


def test_excluir_apaga_arquivos_e_linhas_so_do_aluno(conn, tmp_path):
    a1 = banco.adicionar_rosto(conn, ALUNO_A, recorte(), v(1, 0, 0), "m", QUANDO)
    a2 = banco.adicionar_rosto(conn, ALUNO_A, recorte(), v(1, 1, 0), "m", QUANDO)
    b1 = banco.adicionar_rosto(conn, ALUNO_B, recorte(), v(0, 1, 0), "m", QUANDO)

    assert banco.excluir_biometria(conn, ALUNO_A) == 2

    pasta = tmp_path / "faces"
    assert not (pasta / a1).exists() and not (pasta / a2).exists()
    assert (pasta / b1).is_file()
    assert banco.contar_rostos(conn, ALUNO_A) == 0
    assert banco.contar_rostos(conn, ALUNO_B) == 1


def test_excluir_aluno_inexistente_devolve_zero(conn):
    assert banco.excluir_biometria(conn, ALUNO_A) == 0


def test_excluir_tolera_arquivo_ja_ausente(conn, tmp_path):
    arquivo = banco.adicionar_rosto(conn, ALUNO_A, recorte(), v(1, 0, 0), "m", QUANDO)
    (tmp_path / "faces" / arquivo).unlink()
    assert banco.excluir_biometria(conn, ALUNO_A) == 1


def test_esquema_tem_outbox_e_e_idempotente(conn):
    banco.criar_esquema(conn)
    tabelas = {r["name"] for r in conn.execute("SELECT name FROM sqlite_master WHERE type='table'")}
    assert {"rostos", "outbox"} <= tabelas
    assert "alunos" not in tabelas  # a VPS nao guarda nomes
