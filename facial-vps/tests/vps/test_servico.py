import json
from datetime import datetime
from zoneinfo import ZoneInfo

import numpy as np
import pytest

from app import db, sync
from app.vps import banco
from app.vps.servico import ErroCadastro, Servico
from tests.vps.fakes import ReconhecedorFalso, frame, rosto, v

QUANDO = datetime(2026, 11, 2, 19, tzinfo=ZoneInfo("America/Sao_Paulo"))
LUIS = "11111111-1111-4111-8111-111111111111"
ANA = "22222222-2222-4222-8222-222222222222"
T1 = "terminal-01"


class Portal:
    """Dubla o portal: guarda os payloads e devolve a resposta combinada."""

    def __init__(self):
        self.chamadas: list[dict] = []
        self.falha: Exception | None = None
        self.resposta = {"status": "PRESENCA_REGISTRADA", "primeiroNome": "Luis", "turma": "Jiu-Jitsu"}

    def __call__(self, payload):
        self.chamadas.append(payload)
        if self.falha:
            raise self.falha
        return self.resposta


@pytest.fixture
def cenario(tmp_path, monkeypatch):
    monkeypatch.setattr(banco.config, "DIR_FACES", tmp_path)
    conn = db.conectar(":memory:")
    banco.criar_esquema(conn)
    banco.adicionar_rosto(conn, LUIS, np.zeros((112, 112, 3), np.uint8), v(1, 0, 0), "falso", QUANDO)
    rec = ReconhecedorFalso()
    portal = Portal()
    s = Servico(lambda: conn, rec, portal)
    s.recarregar()
    yield s, rec, portal, conn
    conn.close()


def confirmar(s, terminal=T1, inicio=0.0, n=5):
    return [s.processar(terminal, frame(), agora=inicio + i * 0.1) for i in range(n)]


def test_recarregar_devolve_total_de_rostos(cenario):
    s, *_ = cenario
    assert s.recarregar() == 1


def test_sem_rosto_ou_rosto_pequeno_e_ocioso(cenario):
    s, rec, portal, _ = cenario
    rec.proximos = []
    assert s.processar(T1, frame(), agora=0)["estado"] == "ocioso"
    rec.proximos = [rosto(v(1, 0, 0), largura=109)]
    for i in range(10):
        r = s.processar(T1, frame(), agora=i)
        assert r["estado"] == "ocioso"
        assert r["aluno_id"] is None and r["site"] is None
    assert portal.chamadas == []


def test_maior_rosto_vence_quando_ha_dois(cenario):
    s, rec, portal, conn = cenario
    banco.adicionar_rosto(conn, ANA, np.zeros((112, 112, 3), np.uint8), v(0, 1, 0), "falso", QUANDO)
    s.recarregar()
    # Ana ao fundo (menor), Luis na frente (maior)
    rec.proximos = [rosto(v(0, 1, 0), largura=150), rosto(v(1, 0, 0), largura=300)]
    resultados = confirmar(s)
    assert resultados[-1]["estado"] == "confirmado"
    assert resultados[-1]["aluno_id"] == LUIS
    assert [c["studentId"] for c in portal.chamadas] == [LUIS]


def test_vota_cinco_frames_e_confirma_uma_vez(cenario):
    s, rec, portal, _ = cenario
    rec.proximos = [rosto(v(1, 0, 0))]
    r = confirmar(s)

    for esperado, parcial in zip((0.2, 0.4, 0.6, 0.8), r[:4]):
        assert parcial["estado"] == "vendo"
        assert parcial["progresso"] == pytest.approx(esperado)
        assert parcial["aluno_id"] is None  # nunca revela identidade antes do voto
        assert parcial["site"] is None
        assert parcial["confianca"] > 0.9

    final = r[4]
    assert final["estado"] == "confirmado"
    assert final["progresso"] == 1.0
    assert final["aluno_id"] == LUIS
    assert final["site"] == {"status": "PRESENCA_REGISTRADA", "primeiro_nome": "Luis", "turma": "Jiu-Jitsu"}
    assert len(portal.chamadas) == 1


def test_payload_do_portal_segue_o_contrato(cenario):
    s, rec, portal, _ = cenario
    rec.proximos = [rosto(v(1, 0, 0))]
    confirmar(s)
    payload = portal.chamadas[0]
    assert set(payload) == {"idEvento", "studentId", "similarity", "terminalId", "occurredAt"}
    assert payload["studentId"] == LUIS
    assert payload["terminalId"] == T1
    assert 0.9 < payload["similarity"] <= 1.0
    assert len(payload["idEvento"]) == 36
    assert payload["occurredAt"].endswith("Z")
    ocorrido = datetime.fromisoformat(payload["occurredAt"])
    assert ocorrido.tzinfo is not None


def test_portal_sem_nome_e_turma_vira_none(cenario):
    s, rec, portal, _ = cenario
    portal.resposta = {"status": "ALREADY_PRESENT", "primeiroNome": None, "turma": None}
    rec.proximos = [rosto(v(1, 0, 0))]
    final = confirmar(s)[-1]
    assert final["site"] == {"status": "ALREADY_PRESENT", "primeiro_nome": None, "turma": None}


def test_irmaos_parecidos_viram_desconhecido(cenario):
    """Dois alunos a ~0.05 de distancia: melhor recusar do que errar o nome."""
    s, rec, portal, conn = cenario
    conn.execute("DELETE FROM rostos")
    banco.adicionar_rosto(conn, LUIS, np.zeros((112, 112, 3), np.uint8), v(1, 0, 0), "falso", QUANDO)
    banco.adicionar_rosto(conn, ANA, np.zeros((112, 112, 3), np.uint8), v(1, 0.05, 0), "falso", QUANDO)
    s.recarregar()
    rec.proximos = [rosto(v(1, 0.025, 0))]
    for i in range(20):
        r = s.processar(T1, frame(), agora=i)
        assert r["estado"] == "desconhecido"
        assert r["aluno_id"] is None
    assert portal.chamadas == []


def test_cooldown_nao_reenvia_ao_portal(cenario):
    s, rec, portal, _ = cenario
    rec.proximos = [rosto(v(1, 0, 0))]
    confirmar(s, inicio=0.0)
    segundo = confirmar(s, inicio=1.0)
    assert len(portal.chamadas) == 1
    assert all(r["estado"] != "confirmado" for r in segundo)
    assert all(r["aluno_id"] is None for r in segundo)
    # passado o cooldown, um novo ciclo completo confirma de novo
    terceiro = confirmar(s, inicio=20.0)
    assert terceiro[-1]["estado"] == "confirmado"
    assert len(portal.chamadas) == 2


def test_portal_fora_do_ar_enfileira_e_confirma_sem_site(cenario):
    s, rec, portal, conn = cenario
    portal.falha = OSError("sem rede")
    rec.proximos = [rosto(v(1, 0, 0))]
    final = confirmar(s)[-1]
    assert final["estado"] == "confirmado"
    assert final["aluno_id"] == LUIS
    assert final["site"] is None

    pendentes = sync.pendentes(conn)
    assert len(pendentes) == 1
    assert pendentes[0]["id_evento"] == portal.chamadas[0]["idEvento"]
    # a fila guarda o MESMO payload (idEvento fixo => reenvio idempotente)
    assert json.loads(pendentes[0]["payload_json"]) == portal.chamadas[0]


def test_qualquer_excecao_do_portal_vai_para_a_fila(cenario):
    s, rec, portal, conn = cenario
    portal.falha = TimeoutError("lento")
    rec.proximos = [rosto(v(1, 0, 0))]
    assert confirmar(s)[-1]["estado"] == "confirmado"
    assert sync.total_pendentes(conn) == 1


def test_portal_ok_nao_deixa_nada_na_fila(cenario):
    s, rec, _, conn = cenario
    rec.proximos = [rosto(v(1, 0, 0))]
    confirmar(s)
    assert sync.total_pendentes(conn) == 0


def test_estado_de_terminais_distintos_nao_se_mistura(cenario):
    s, rec, portal, _ = cenario
    rec.proximos = [rosto(v(1, 0, 0))]
    a = [s.processar("terminal-a", frame(), agora=i) for i in range(3)]
    b = [s.processar("terminal-b", frame(), agora=i) for i in range(5)]
    assert b[-1]["estado"] == "confirmado"
    assert len(portal.chamadas) == 1 and portal.chamadas[0]["terminalId"] == "terminal-b"
    # terminal-a continua de onde parou, sem herdar os votos de b
    assert a[-1]["progresso"] == pytest.approx(0.6)
    quarto = s.processar("terminal-a", frame(), agora=3)
    assert quarto["estado"] == "vendo" and quarto["progresso"] == pytest.approx(0.8)
    quinto = s.processar("terminal-a", frame(), agora=4)
    assert quinto["estado"] == "confirmado"
    assert [c["terminalId"] for c in portal.chamadas] == ["terminal-b", "terminal-a"]


def test_trocar_de_pessoa_no_meio_zera_o_voto(cenario):
    s, rec, portal, conn = cenario
    banco.adicionar_rosto(conn, ANA, np.zeros((112, 112, 3), np.uint8), v(0, 1, 0), "falso", QUANDO)
    s.recarregar()
    rec.proximos = [rosto(v(1, 0, 0))]
    for i in range(3):
        s.processar(T1, frame(), agora=i)
    rec.proximos = [rosto(v(0, 1, 0))]
    r = s.processar(T1, frame(), agora=3)
    assert r["estado"] == "vendo" and r["progresso"] == pytest.approx(0.2)
    assert portal.chamadas == []


def test_cadastrar_exige_um_unico_rosto_grande(cenario):
    s, rec, _, conn = cenario
    antes = banco.contar_rostos(conn)

    rec.proximos = []
    with pytest.raises(ErroCadastro) as e:
        s.cadastrar_rosto(ANA, frame(), QUANDO)
    assert e.value.codigo == "nenhum_rosto"

    rec.proximos = [rosto(v(0, 1, 0)), rosto(v(0, 0, 1))]
    with pytest.raises(ErroCadastro) as e:
        s.cadastrar_rosto(ANA, frame(), QUANDO)
    assert e.value.codigo == "varios_rostos"

    rec.proximos = [rosto(v(0, 1, 0), largura=80)]
    with pytest.raises(ErroCadastro) as e:
        s.cadastrar_rosto(ANA, frame(), QUANDO)
    assert e.value.codigo == "rosto_pequeno"

    assert banco.contar_rostos(conn) == antes  # recusa nao deixa lixo


def test_cadastrar_recarrega_catalogo_e_reconhece_em_seguida(cenario):
    s, rec, portal, conn = cenario
    rec.proximos = [rosto(v(0, 1, 0))]
    assert s.cadastrar_rosto(ANA, frame(), QUANDO) == {"rostos": 1}
    assert s.cadastrar_rosto(ANA, frame(), QUANDO) == {"rostos": 2}

    final = confirmar(s)[-1]
    assert final["estado"] == "confirmado" and final["aluno_id"] == ANA
    assert banco.contar_rostos(conn, ANA) == 2


def test_excluir_remove_e_para_de_reconhecer(cenario):
    s, rec, portal, conn = cenario
    rec.proximos = [rosto(v(1, 0, 0))]
    assert s.excluir(LUIS) == 1
    assert s.excluir(LUIS) == 0
    for i in range(10):
        assert s.processar(T1, frame(), agora=i)["estado"] == "desconhecido"
    assert portal.chamadas == []
    assert banco.contar_rostos(conn) == 0
