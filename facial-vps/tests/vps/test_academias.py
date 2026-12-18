"""Isolamento entre academias: o servico de reconhecimento e UM so, mas cada academia so enxerga o que e dela."""

from datetime import datetime
from zoneinfo import ZoneInfo

import numpy as np
import pytest

from app import config, db
from app.vps import banco, desconhecidos
from app.vps.servico import ErroCadastro, Servico
from app.vps.tokens import ACADEMIA_PADRAO
from tests.vps.fakes import ReconhecedorFalso, frame, rosto, v
from tests.vps.test_servico import ANA, LUIS, Portal, T1, quadros

QUANDO = datetime(2026, 11, 2, 19, tzinfo=ZoneInfo("America/Sao_Paulo"))
A1 = ACADEMIA_PADRAO
A2 = "0123456789abcdef0123456789abcdef"


@pytest.fixture
def duas(tmp_path, monkeypatch):
    """Luis treina na academia 1, Ana na academia 2."""
    monkeypatch.setattr(banco.config, "DIR_FACES", tmp_path)
    monkeypatch.setattr(desconhecidos.config, "DIR_NAO_IDENTIFICADOS", tmp_path / "nao")
    conn = db.conectar(":memory:")
    banco.criar_esquema(conn)
    recorte = np.zeros((112, 112, 3), np.uint8)
    banco.adicionar_rosto(conn, LUIS, recorte, v(1, 0, 0), "falso", QUANDO, A1)
    banco.adicionar_rosto(conn, ANA, recorte, v(0, 1, 0), "falso", QUANDO, A2)
    rec = ReconhecedorFalso()
    portal = Portal()
    s = Servico(lambda: conn, rec, portal)
    s.recarregar()
    yield s, rec, portal, conn
    conn.close()


def _confirmados(respostas):
    return {c["aluno_id"] for r in respostas for c in r["confirmados"]}


def test_catalogos_separados_por_academia(duas):
    _, _, _, conn = duas
    assert [a for a, _ in banco.carregar_catalogo(conn, "falso", A1)] == [LUIS]
    assert [a for a, _ in banco.carregar_catalogo(conn, "falso", A2)] == [ANA]
    assert set(banco.carregar_catalogos(conn, "falso")) == {A1, A2}


def test_terminal_nao_reconhece_aluno_de_outra_academia(duas):
    s, rec, portal, _ = duas
    rec.proximos = [rosto(v(1, 0, 0))]  # o rosto do Luis (academia 1)
    na_outra = [s.processar(T1, frame(), agora=i * 0.3, academia_id=A2) for i in range(8)]
    assert _confirmados(na_outra) == set()
    assert portal.chamadas == []
    na_propria = [s.processar(T1, frame(), agora=10 + i * 0.3, academia_id=A1) for i in range(8)]
    assert _confirmados(na_propria) == {LUIS}


def test_mesmo_nome_de_terminal_em_duas_academias_nao_divide_estado(duas):
    s, rec, portal, _ = duas
    rec.proximos = [rosto(v(1, 0, 0))]
    [s.processar(T1, frame(), agora=i * 0.3, academia_id=A1) for i in range(8)]
    # Luis acabou de ser confirmado na academia 1; o terminal "terminal-01" da academia 2 e outro terminal.
    assert s._terminal(T1, A1) is not s._terminal(T1, A2)
    assert s._terminal(T1, A1).ultima_confirmacao and not s._terminal(T1, A2).ultima_confirmacao


def test_cadastro_nao_acusa_rosto_parecido_de_outra_academia(duas):
    """O aviso 'rosto parecido' nunca pode revelar que a pessoa treina em outra academia."""
    s, rec, _, conn = duas
    rec.proximos = [rosto(v(1, 0, 0))]  # igual ao do Luis, que e da academia 1
    assert s.cadastrar_rosto("44444444-4444-4444-8444-444444444444", frame(), QUANDO, A2) == {"rostos": 1}
    with pytest.raises(ErroCadastro) as erro:  # dentro da mesma academia continua valendo
        s.cadastrar_rosto("55555555-5555-4555-8555-555555555555", frame(), QUANDO, A2)
    assert erro.value.codigo == "rosto_parecido_com_outro_aluno"


def test_excluir_so_apaga_da_propria_academia(duas):
    s, _, _, conn = duas
    assert s.excluir(LUIS, A2) == 0  # outra academia nao apaga a biometria do Luis
    assert banco.contar_rostos(conn, LUIS) == 1
    assert s.excluir(LUIS, A1) == 1
    assert banco.contar_rostos(conn, LUIS) == 0


def test_nao_identificados_ficam_na_academia_de_quem_viu(duas):
    s, rec, _, _ = duas
    rec.proximos = [rosto(v(0, 0, 1))]  # ninguem conhecido
    for i in range(config.DESCONHECIDOS_REGISTRAR + 10):
        s.processar(T1, frame(), agora=i * 0.3, academia_id=A1)
    lista1 = s.listar_desconhecidos(A1)
    assert len(lista1) == 1
    assert s.listar_desconhecidos(A2) == []
    id_ = lista1[0]["id"]
    assert s.foto_desconhecido(id_, A1) is not None
    assert s.foto_desconhecido(id_, A2) is None  # a foto de uma academia nao abre pela outra
    assert s.excluir_desconhecido(id_, A2) is False
    assert len(s.listar_desconhecidos(A1)) == 1
    assert s.excluir_desconhecido(id_, A1) is True


def test_mesma_pessoa_em_duas_academias_vira_dois_registros(duas):
    _, _, _, conn = duas
    recorte = np.zeros((112, 112, 3), np.uint8)
    a, novo_a = desconhecidos.registrar(conn, recorte, v(0, 0, 1), "falso", T1, academia_id=A1)
    b, novo_b = desconhecidos.registrar(conn, recorte, v(0, 0, 1), "falso", T1, academia_id=A2)
    assert novo_a and novo_b and a != b


def test_banco_antigo_sem_coluna_de_academia_e_migrado_para_a_academia_1(tmp_path):
    conn = db.conectar(":memory:")
    conn.executescript(
        "CREATE TABLE rostos (id INTEGER PRIMARY KEY AUTOINCREMENT, aluno_id TEXT NOT NULL, caminho_recorte TEXT NOT NULL,"
        " vetor BLOB NOT NULL, modelo TEXT NOT NULL, criado_em TEXT NOT NULL);"
        "CREATE TABLE desconhecidos (id TEXT PRIMARY KEY, caminho TEXT NOT NULL, vetor BLOB NOT NULL, modelo TEXT NOT NULL,"
        " primeiro_em TEXT NOT NULL, ultimo_em TEXT NOT NULL, vezes INTEGER NOT NULL DEFAULT 1, terminal TEXT);"
    )
    conn.execute(
        "INSERT INTO rostos (aluno_id, caminho_recorte, vetor, modelo, criado_em) VALUES (?, 'x.jpg', ?, 'falso', 'agora')",
        (LUIS, banco.vetor_para_blob(v(1, 0, 0))),
    )
    banco.criar_esquema(conn)
    banco.criar_esquema(conn)  # idempotente
    assert [a for a, _ in banco.carregar_catalogo(conn, "falso", A1)] == [LUIS]
    assert banco.carregar_catalogo(conn, "falso", A2) == []
    conn.close()
