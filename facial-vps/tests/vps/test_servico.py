import json
from datetime import datetime
from zoneinfo import ZoneInfo

import numpy as np
import pytest

from app import config, db, sync
from app.vps import banco, desconhecidos
from app.vps.servico import ErroCadastro, Servico
from tests.vps.fakes import ReconhecedorFalso, frame, rosto, v

QUANDO = datetime(2026, 11, 2, 19, tzinfo=ZoneInfo("America/Sao_Paulo"))
LUIS = "11111111-1111-4111-8111-111111111111"
ANA = "22222222-2222-4222-8222-222222222222"
BIA = "33333333-3333-4333-8333-333333333333"
T1 = "terminal-01"

#: Vetor com similaridade ~0.5 com v(1, 0, 0): passa o limiar (0.45), mas NAO o caminho rapido (0.60).
MEIO = v(1, 1.7320508, 0)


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
    monkeypatch.setattr(desconhecidos.config, "DIR_NAO_IDENTIFICADOS", tmp_path / "nao")
    conn = db.conectar(":memory:")
    banco.criar_esquema(conn)
    banco.adicionar_rosto(conn, LUIS, np.zeros((112, 112, 3), np.uint8), v(1, 0, 0), "falso", QUANDO)
    rec = ReconhecedorFalso()
    portal = Portal()
    s = Servico(lambda: conn, rec, portal)
    s.recarregar()
    yield s, rec, portal, conn
    conn.close()


def adicionar(conn, aluno, vetor):
    banco.adicionar_rosto(conn, aluno, np.zeros((112, 112, 3), np.uint8), vetor, "falso", QUANDO)


def quadros(s, n, terminal=T1, inicio=0.0, passo=0.3):
    return [s.processar(terminal, frame(), agora=inicio + i * passo) for i in range(n)]


def confirmacoes(respostas):
    """Todos os confirmados de uma sequencia de respostas, em ordem."""
    return [c for r in respostas for c in r["confirmados"]]


def test_recarregar_devolve_total_de_rostos(cenario):
    s, *_ = cenario
    assert s.recarregar() == 1


# --------------------------------------------------------------- sem confirmacao


def test_sem_rosto_ou_rosto_pequeno_e_ocioso(cenario):
    s, rec, portal, _ = cenario
    rec.proximos = []
    assert s.processar(T1, frame(), agora=0)["estado"] == "ocioso"
    rec.proximos = [rosto(v(1, 0, 0), largura=config.LARGURA_MIN_RECONHECER - 1)]
    for i in range(10):
        r = s.processar(T1, frame(), agora=i)
        assert r["estado"] == "ocioso"
        assert r["aluno_id"] is None and r["site"] is None and r["confirmados"] == []
    assert portal.chamadas == []


def test_o_reconhecimento_nao_exige_chegar_perto_como_o_cadastro(cenario):
    """Corredor de 1 m: rosto de 130 px e reconhecido (cadastro exige 160)."""
    s, rec, portal, _ = cenario
    assert config.LARGURA_MIN_RECONHECER < 130 < max(config.LARGURA_MIN_ROSTO, config.LARGURA_MIN_CADASTRO)
    rec.proximos = [rosto(v(1, 0, 0), largura=130)]
    assert len(confirmacoes(quadros(s, 3))) == 1


def test_irmaos_parecidos_viram_desconhecido(cenario):
    """Dois alunos a ~0.05 de distancia: melhor recusar do que errar o nome."""
    s, rec, portal, conn = cenario
    conn.execute("DELETE FROM rostos")
    adicionar(conn, LUIS, v(1, 0, 0))
    adicionar(conn, ANA, v(1, 0.05, 0))
    s.recarregar()
    rec.proximos = [rosto(v(1, 0.025, 0))]
    for i in range(20):
        r = s.processar(T1, frame(), agora=i)
        assert r["estado"] == "desconhecido"
        assert r["aluno_id"] is None
    assert portal.chamadas == []


def test_vendo_nunca_revela_a_identidade(cenario):
    s, rec, _, _ = cenario
    rec.proximos = [rosto(MEIO)]
    primeiro = s.processar(T1, frame(), agora=0)
    assert primeiro["estado"] == "vendo"
    assert primeiro["aluno_id"] is None and primeiro["site"] is None and primeiro["confirmados"] == []
    assert primeiro["reconhecendo"] == 1 and primeiro["rostos"] == 1


# ------------------------------------------------------------------ confirmacao


def test_caminho_rapido_confirma_em_dois_quadros_com_similaridade_alta(cenario):
    s, rec, portal, _ = cenario
    rec.proximos = [rosto(v(1, 0, 0))]
    r = quadros(s, 3)
    assert r[0]["estado"] == "vendo"
    assert r[1]["estado"] == "confirmado"
    assert r[1]["aluno_id"] == LUIS
    assert r[1]["site"] == {"status": "PRESENCA_REGISTRADA", "primeiro_nome": "Luis", "turma": "Jiu-Jitsu"}
    assert [c["aluno_id"] for c in r[1]["confirmados"]] == [LUIS]
    assert len(portal.chamadas) == 1
    assert r[2]["estado"] != "confirmado"  # confirma uma unica vez


def test_similaridade_media_pede_tres_quadros(cenario):
    s, rec, portal, _ = cenario
    rec.proximos = [rosto(MEIO)]
    r = quadros(s, 4)
    assert [x["estado"] for x in r[:3]] == ["vendo", "vendo", "confirmado"]
    assert r[0]["progresso"] == pytest.approx(1 / 3, abs=1e-3)
    assert r[1]["progresso"] == pytest.approx(2 / 3, abs=1e-3)
    assert len(portal.chamadas) == 1


def test_payload_do_portal_segue_o_contrato(cenario):
    s, rec, portal, _ = cenario
    rec.proximos = [rosto(v(1, 0, 0))]
    quadros(s, 3)
    payload = portal.chamadas[0]
    assert set(payload) == {"idEvento", "studentId", "similarity", "terminalId", "occurredAt"}
    assert payload["studentId"] == LUIS
    assert payload["terminalId"] == T1
    assert 0.9 < payload["similarity"] <= 1.0
    assert len(payload["idEvento"]) == 36
    assert payload["occurredAt"].endswith("Z")
    assert datetime.fromisoformat(payload["occurredAt"]).tzinfo is not None


def test_portal_sem_nome_e_turma_vira_none(cenario):
    s, rec, portal, _ = cenario
    portal.resposta = {"status": "ALREADY_PRESENT", "primeiroNome": None, "turma": None}
    rec.proximos = [rosto(v(1, 0, 0))]
    c = confirmacoes(quadros(s, 3))[0]
    assert c["site"] == {"status": "ALREADY_PRESENT", "primeiro_nome": None, "turma": None}


def test_votos_de_pessoas_diferentes_na_mesma_trilha_nao_confirmam(cenario):
    """Quadros alternando entre dois alunos: a concordancia cai abaixo do minimo e ninguem e confirmado."""
    s, rec, portal, conn = cenario
    adicionar(conn, ANA, v(0, 1, 0))
    s.recarregar()
    for i in range(8):
        rec.proximos = [rosto(v(1, 0, 0) if i % 2 == 0 else v(0, 1, 0))]
        s.processar(T1, frame(), agora=i * 0.3)
    assert portal.chamadas == []


# ------------------------------------------------------------ varias pessoas


def test_varias_criancas_juntas_sao_confirmadas_cada_uma_na_sua_trilha(cenario):
    s, rec, portal, conn = cenario
    adicionar(conn, ANA, v(0, 1, 0))
    adicionar(conn, BIA, v(0, 0, 1))
    s.recarregar()
    rec.proximos = [rosto(v(1, 0, 0), x=0), rosto(v(0, 1, 0), x=400), rosto(v(0, 0, 1), x=800)]
    resp = quadros(s, 3)
    assert {c["aluno_id"] for c in confirmacoes(resp)} == {LUIS, ANA, BIA}
    assert sorted(c["studentId"] for c in portal.chamadas) == sorted([LUIS, ANA, BIA])
    assert resp[1]["rostos"] == 3


def test_confirmados_nao_sao_vetorizados_de_novo(cenario):
    """Quem ja foi reconhecido sai do calculo caro: so os rostos novos custam tempo."""
    s, rec, portal, conn = cenario
    adicionar(conn, ANA, v(0, 1, 0))
    s.recarregar()
    rec.proximos = [rosto(v(1, 0, 0), x=0), rosto(v(0, 1, 0), x=400)]
    quadros(s, 2)
    assert len(portal.chamadas) == 2
    antes = rec.vetorizados
    quadros(s, 5, inicio=1.0)
    assert rec.vetorizados == antes


def test_mesmo_aluno_em_dois_rostos_ao_mesmo_tempo_nao_e_confirmado_duas_vezes(cenario):
    """Um aluno so tem um rosto: dois rostos parecidos com ele nao geram duas presencas."""
    s, rec, portal, _ = cenario
    rec.proximos = [rosto(v(1, 0, 0), x=0), rosto(MEIO, x=500)]
    quadros(s, 6)
    assert [c["studentId"] for c in portal.chamadas] == [LUIS]


def test_teto_de_vetorizacao_por_quadro(cenario, monkeypatch):
    s, rec, _, _ = cenario
    monkeypatch.setattr(config, "MAX_VETORES_QUADRO", 2)
    rec.proximos = [rosto(MEIO, x=i * 300) for i in range(5)]
    s.processar(T1, frame(), agora=0)
    assert rec.vetorizados == 2


def test_visitante_desconhecido_deixa_de_custar_o_quadro_inteiro(cenario):
    """Quem nao esta cadastrado e tentado de 3 em 3 quadros depois de muitas falhas."""
    s, rec, portal, _ = cenario
    rec.proximos = [rosto(v(0, 0, 1))]  # ninguem no catalogo se parece com ele
    quadros(s, 40)
    assert rec.vetorizados < 40  # sem a otimizacao seriam 40
    assert rec.vetorizados >= config.DESCONHECIDOS_ESPACAR  # mas ele continua sendo tentado
    assert portal.chamadas == []


def test_rostos_maiores_vao_primeiro_quando_ha_teto(cenario, monkeypatch):
    s, rec, portal, conn = cenario
    adicionar(conn, ANA, v(0, 1, 0))
    s.recarregar()
    monkeypatch.setattr(config, "MAX_VETORES_QUADRO", 1)
    # Ana esta mais perto (maior) e Luis ao fundo: com teto 1, so a Ana e processada.
    rec.proximos = [rosto(v(1, 0, 0), largura=100, x=0), rosto(v(0, 1, 0), largura=300, x=500)]
    resp = quadros(s, 3)
    assert {c["aluno_id"] for c in confirmacoes(resp)} == {ANA}


# --------------------------------------------------------------------- cooldown


def test_cooldown_nao_reenvia_ao_portal(cenario):
    s, rec, portal, _ = cenario
    rec.proximos = [rosto(v(1, 0, 0))]
    quadros(s, 2, inicio=0.0)
    # a crianca sai de quadro e volta: trilha nova, mas o aluno esta em cooldown
    rec.proximos = []
    s.processar(T1, frame(), agora=3.0)
    rec.proximos = [rosto(v(1, 0, 0))]
    segundo = quadros(s, 3, inicio=10.0)
    assert len(portal.chamadas) == 1
    assert all(r["estado"] != "confirmado" for r in segundo)
    assert all(r["aluno_id"] is None for r in segundo)


def test_depois_do_cooldown_confirma_de_novo(cenario):
    s, rec, portal, _ = cenario
    rec.proximos = [rosto(v(1, 0, 0))]
    quadros(s, 2, inicio=0.0)
    rec.proximos = []
    s.processar(T1, frame(), agora=5.0)
    rec.proximos = [rosto(v(1, 0, 0))]
    depois = quadros(s, 3, inicio=config.COOLDOWN_ALUNO_SEGUNDOS + 20)
    assert any(r["estado"] == "confirmado" for r in depois)
    assert len(portal.chamadas) == 2


# --------------------------------------------------------------- portal fora


def test_portal_fora_do_ar_enfileira_e_confirma_sem_site(cenario):
    s, rec, portal, conn = cenario
    portal.falha = OSError("sem rede")
    rec.proximos = [rosto(v(1, 0, 0))]
    c = confirmacoes(quadros(s, 3))[0]
    assert c["aluno_id"] == LUIS and c["site"] is None

    pendentes = sync.pendentes(conn)
    assert len(pendentes) == 1
    assert pendentes[0]["id_evento"] == portal.chamadas[0]["idEvento"]
    # a fila guarda o MESMO payload (idEvento fixo => reenvio idempotente)
    assert json.loads(pendentes[0]["payload_json"]) == portal.chamadas[0]


def test_qualquer_excecao_do_portal_vai_para_a_fila(cenario):
    s, rec, portal, conn = cenario
    portal.falha = TimeoutError("lento")
    rec.proximos = [rosto(v(1, 0, 0))]
    assert len(confirmacoes(quadros(s, 3))) == 1
    assert sync.total_pendentes(conn) == 1


def test_portal_ok_nao_deixa_nada_na_fila(cenario):
    s, rec, _, conn = cenario
    rec.proximos = [rosto(v(1, 0, 0))]
    quadros(s, 3)
    assert sync.total_pendentes(conn) == 0


def test_estado_de_terminais_distintos_nao_se_mistura(cenario):
    s, rec, portal, _ = cenario
    rec.proximos = [rosto(MEIO)]
    a = quadros(s, 2, terminal="terminal-a")
    b = quadros(s, 3, terminal="terminal-b")
    assert b[-1]["estado"] == "confirmado"
    assert [c["terminalId"] for c in portal.chamadas] == ["terminal-b"]
    # terminal-a continua de onde parou, sem herdar os votos de b
    assert a[-1]["estado"] == "vendo"
    terceiro = s.processar("terminal-a", frame(), agora=0.9)
    assert terceiro["estado"] == "confirmado"
    assert [c["terminalId"] for c in portal.chamadas] == ["terminal-b", "terminal-a"]


# ------------------------------------------------------------ turma da hora


def test_definir_contexto_conta_os_alunos_e_expira(cenario, monkeypatch):
    s, rec, *_ = cenario
    assert s.definir_contexto(T1, [LUIS, ANA], agora=100.0) == 2
    terminal = s._terminal(T1)
    assert terminal.preferidos == {LUIS, ANA}
    assert terminal.preferidos_ate == pytest.approx(100.0 + config.CONTEXTO_TTL_SEGUNDOS)


def test_aluno_da_turma_desempata_irmaos_parecidos(cenario):
    """Margem real de ~0.05 (menor que o minimo 0.08): sem contexto recusa; com o aluno na turma, decide."""
    s, rec, portal, conn = cenario
    conn.execute("DELETE FROM rostos")
    # face = (1, 0): similaridade 0.80 com LUIS e 0.75 com ANA
    adicionar(conn, LUIS, np.array([0.8, 0.6], dtype=np.float32))
    adicionar(conn, ANA, np.array([0.75, 0.6614378], dtype=np.float32))
    s.recarregar()
    rec.proximos = [rosto(np.array([1.0, 0.0], dtype=np.float32))]

    sem = quadros(s, 6)
    assert all(r["estado"] == "desconhecido" for r in sem) and portal.chamadas == []

    s.definir_contexto(T1, [LUIS], agora=0.0)
    com = quadros(s, 6, inicio=5.0)
    assert LUIS in {c["aluno_id"] for c in confirmacoes(com)}
    assert [c["studentId"] for c in portal.chamadas] == [LUIS]


# ------------------------------------------------------------ nao identificados


def test_pessoa_nao_reconhecida_e_guardada_uma_vez_apos_alguns_quadros(cenario):
    s, rec, portal, _ = cenario
    rec.proximos = [rosto(v(0, 0, 1))]  # ninguem do catalogo se parece com ela
    quadros(s, config.DESCONHECIDOS_REGISTRAR - 1)
    assert s.listar_desconhecidos() == []  # ainda cedo: pode ser so um quadro ruim
    quadros(s, 12, inicio=2.0)
    lista = s.listar_desconhecidos()
    assert len(lista) == 1 and lista[0]["vezes"] == 1
    assert s.foto_desconhecido(lista[0]["id"]).exists()
    assert portal.chamadas == []


def test_quem_sai_e_volta_conta_a_mais_sem_nova_foto(cenario):
    s, rec, *_ = cenario
    rec.proximos = [rosto(v(0, 0, 1))]
    quadros(s, 6)
    rec.proximos = []
    s.processar(T1, frame(), agora=10.0)  # a trilha expira
    rec.proximos = [rosto(v(0, 0, 1))]
    quadros(s, 6, inicio=20.0)
    lista = s.listar_desconhecidos()
    assert len(lista) == 1 and lista[0]["vezes"] == 2


def test_crianca_reconhecida_depois_deixa_de_ser_desconhecida(cenario):
    s, rec, portal, _ = cenario
    rec.proximos = [rosto(v(0, 0, 1))]
    quadros(s, 5)
    assert len(s.listar_desconhecidos()) == 1
    rec.proximos = [rosto(v(1, 0, 0))]  # virou o rosto e agora e reconhecida (mesma posicao: mesma trilha)
    quadros(s, 8, inicio=2.0)
    assert [c["studentId"] for c in portal.chamadas] == [LUIS]
    assert s.listar_desconhecidos() == []


def test_rosto_pequeno_demais_nao_e_guardado(cenario):
    s, rec, *_ = cenario
    rec.proximos = [rosto(v(0, 0, 1), largura=config.LARGURA_MIN_RECONHECER - 1)]
    quadros(s, 12)
    assert s.listar_desconhecidos() == []


def test_excluir_e_purgar_pelo_servico(cenario):
    s, rec, *_ = cenario
    rec.proximos = [rosto(v(0, 0, 1))]
    quadros(s, 6)
    id_ = s.listar_desconhecidos()[0]["id"]
    assert s.excluir_desconhecido(id_) is True
    assert s.excluir_desconhecido(id_) is False
    assert s.purgar_desconhecidos() == 0


# --------------------------------------------------------------------- cadastro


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

    c = confirmacoes(quadros(s, 3))[0]
    assert c["aluno_id"] == ANA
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
