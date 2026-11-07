import struct
from datetime import datetime

import cv2
import numpy as np
import pytest
from fastapi.testclient import TestClient

from app import db
from app.vps import banco, tokens
from app.vps.api import criar_api
from app.vps.servico import Servico
from tests.vps.fakes import ReconhecedorFalso, rosto, v

SEGREDO_SITE = "segredo-do-site"
SEGREDO_TERMINAL = "segredo-do-terminal"
AGORA = 1_000_000
LUIS = "11111111-1111-4111-8111-111111111111"
ANA = "22222222-2222-4222-8222-222222222222"


def jpeg(largura=64, altura=48) -> bytes:
    ok, buf = cv2.imencode(".jpg", np.full((altura, largura, 3), 100, np.uint8))
    assert ok
    return buf.tobytes()


class Portal:
    def __init__(self):
        self.chamadas = []

    def __call__(self, payload):
        self.chamadas.append(payload)
        return {"status": "PRESENCA_REGISTRADA", "primeiroNome": "Luis", "turma": "Jiu-Jitsu"}


@pytest.fixture
def ctx(tmp_path, monkeypatch):
    monkeypatch.setattr(banco.config, "DIR_FACES", tmp_path)
    conn = db.conectar(":memory:")
    banco.criar_esquema(conn)
    rec = ReconhecedorFalso()
    portal = Portal()
    servico = Servico(lambda: conn, rec, portal)
    app = criar_api(servico, SEGREDO_SITE, SEGREDO_TERMINAL, agora_unix=lambda: AGORA)
    cliente = TestClient(app)
    yield cliente, rec, portal, conn
    conn.close()


def bearer(segredo=SEGREDO_TERMINAL, terminal="terminal-01", agora=AGORA, validade=3600):
    return {"Authorization": f"Bearer {tokens.gerar_token(segredo, terminal, agora, validade)}"}


SITE = {"X-Facial-Secret": SEGREDO_SITE}


# ------------------------------------------------------------ /v1/reconhecer


def test_reconhecer_sem_token_401(ctx):
    cliente, *_ = ctx
    r = cliente.post("/v1/reconhecer", content=jpeg())
    assert r.status_code == 401
    assert r.json() == {"erro": "nao_autorizado"}


def test_reconhecer_token_invalido_ou_de_outro_segredo_401(ctx):
    cliente, *_ = ctx
    assert cliente.post("/v1/reconhecer", content=jpeg(), headers=bearer(segredo="outro")).status_code == 401
    assert cliente.post("/v1/reconhecer", content=jpeg(), headers={"Authorization": "Bearer lixo"}).status_code == 401
    assert cliente.post("/v1/reconhecer", content=jpeg(), headers={"Authorization": "Basic abc"}).status_code == 401
    # o segredo do site nao serve como token de terminal
    assert cliente.post("/v1/reconhecer", content=jpeg(), headers=SITE).status_code == 401


def test_reconhecer_token_expirado_401(ctx):
    cliente, *_ = ctx
    r = cliente.post("/v1/reconhecer", content=jpeg(), headers=bearer(agora=AGORA - 7200, validade=3600))
    assert r.status_code == 401


def test_reconhecer_jpeg_valido_devolve_estado(ctx):
    cliente, rec, _, _ = ctx
    rec.proximos = []
    r = cliente.post("/v1/reconhecer", content=jpeg(), headers=bearer())
    assert r.status_code == 200
    assert r.json() == {"estado": "ocioso", "progresso": 0.0, "confianca": 0.0, "aluno_id": None, "site": None}


def test_reconhecer_confirma_apos_cinco_quadros(ctx):
    cliente, rec, portal, conn = ctx
    banco.adicionar_rosto(
        conn, LUIS, np.zeros((112, 112, 3), np.uint8), v(1, 0, 0), "falso",
        datetime(2026, 11, 2),
    )
    cliente.app.state.servico.recarregar()
    rec.proximos = [rosto(v(1, 0, 0))]
    respostas = [cliente.post("/v1/reconhecer", content=jpeg(), headers=bearer()).json() for _ in range(5)]
    assert [r["estado"] for r in respostas] == ["vendo"] * 4 + ["confirmado"]
    assert all(r["aluno_id"] is None for r in respostas[:4])
    assert respostas[4]["aluno_id"] == LUIS
    assert respostas[4]["site"] == {"status": "PRESENCA_REGISTRADA", "primeiro_nome": "Luis", "turma": "Jiu-Jitsu"}
    assert portal.chamadas[0]["terminalId"] == "terminal-01"


def test_corpo_vazio_400(ctx):
    cliente, *_ = ctx
    r = cliente.post("/v1/reconhecer", content=b"", headers=bearer())
    assert r.status_code == 400
    assert r.json() == {"erro": "corpo_vazio"}


def test_corpo_maior_que_limite_413(ctx, monkeypatch):
    cliente, *_ = ctx
    monkeypatch.setattr(banco.config, "LIMITE_UPLOAD_BYTES", 1024)
    r = cliente.post("/v1/reconhecer", content=b"\xff\xd8\xff" + b"0" * 2000, headers=bearer())
    assert r.status_code == 413
    assert r.json() == {"erro": "corpo_grande_demais"}


def test_corpo_maior_que_2mb_do_contrato_413_e_jpeg_pequeno_passa(ctx):
    cliente, *_ = ctx
    r = cliente.post("/v1/reconhecer", content=b"\xff\xd8\xff" + b"0" * 2_097_152, headers=bearer())
    assert r.status_code == 413
    r = cliente.post("/v1/reconhecer", content=jpeg(), headers=bearer())
    assert r.status_code == 200


def test_nao_jpeg_devolve_422_imagem_invalida(ctx):
    cliente, *_ = ctx
    for lixo in (b"isto nao e uma imagem", b"\x89PNG\r\n\x1a\n" + b"0" * 50, b"\xff\xd8\xff" + b"lixo" * 20):
        r = cliente.post("/v1/reconhecer", content=lixo, headers=bearer())
        assert r.status_code == 422, lixo
        assert r.json() == {"erro": "imagem_invalida"}


def test_jpeg_que_declara_dimensao_absurda_e_recusado_antes_de_decodificar(ctx):
    """2 MB de JPEG podem pedir gigabytes de memoria ao decodificar."""
    cliente, *_ = ctx
    dados = bytearray(jpeg())
    sof = dados.find(b"\xff\xc0")
    assert sof > 0
    dados[sof + 5 : sof + 9] = struct.pack(">HH", 30000, 30000)
    r = cliente.post("/v1/reconhecer", content=bytes(dados), headers=bearer())
    assert r.status_code == 422
    assert r.json() == {"erro": "imagem_invalida"}


# --------------------------------------------------- /v1/alunos/{id}/rostos


def test_rostos_sem_segredo_401(ctx):
    cliente, *_ = ctx
    assert cliente.post(f"/v1/alunos/{LUIS}/rostos", content=jpeg()).status_code == 401
    assert cliente.post(f"/v1/alunos/{LUIS}/rostos", content=jpeg(), headers={"X-Facial-Secret": "errado"}).status_code == 401
    # token de terminal nao cadastra rostos
    assert cliente.post(f"/v1/alunos/{LUIS}/rostos", content=jpeg(), headers=bearer()).status_code == 401


def test_rostos_aluno_id_nao_uuid_422(ctx):
    cliente, rec, _, conn = ctx
    rec.proximos = [rosto(v(1, 0, 0))]
    for ruim in ("123", "../../etc/passwd", "nao-e-uuid", "11111111111141118111111111111111"):
        r = cliente.post(f"/v1/alunos/{ruim}/rostos", content=jpeg(), headers=SITE)
        assert r.status_code in (404, 422), ruim
        if r.status_code == 422:
            assert r.json() == {"erro": "aluno_id_invalido"}
    assert banco.contar_rostos(conn) == 0


def test_rostos_ok_devolve_contagem(ctx):
    cliente, rec, _, conn = ctx
    rec.proximos = [rosto(v(1, 0, 0))]
    r = cliente.post(f"/v1/alunos/{LUIS}/rostos", content=jpeg(), headers=SITE)
    assert r.status_code == 200 and r.json() == {"rostos": 1}
    r = cliente.post(f"/v1/alunos/{LUIS.upper()}/rostos", content=jpeg(), headers=SITE)
    assert r.json() == {"rostos": 2}  # UUID maiusculo cai no mesmo aluno
    assert banco.contar_rostos(conn, LUIS) == 2


def test_rostos_recusas_viram_422_com_codigo(ctx):
    cliente, rec, _, conn = ctx
    rec.proximos = []
    r = cliente.post(f"/v1/alunos/{LUIS}/rostos", content=jpeg(), headers=SITE)
    assert (r.status_code, r.json()) == (422, {"erro": "nenhum_rosto"})
    rec.proximos = [rosto(v(1, 0, 0)), rosto(v(0, 1, 0))]
    r = cliente.post(f"/v1/alunos/{LUIS}/rostos", content=jpeg(), headers=SITE)
    assert (r.status_code, r.json()) == (422, {"erro": "varios_rostos"})
    rec.proximos = [rosto(v(1, 0, 0), largura=50)]
    r = cliente.post(f"/v1/alunos/{LUIS}/rostos", content=jpeg(), headers=SITE)
    assert (r.status_code, r.json()) == (422, {"erro": "rosto_pequeno"})
    assert banco.contar_rostos(conn) == 0


def test_rostos_lixo_no_upload_nunca_vira_500(ctx):
    cliente, rec, _, _ = ctx
    rec.proximos = [rosto(v(1, 0, 0))]
    assert cliente.post(f"/v1/alunos/{LUIS}/rostos", content=b"", headers=SITE).status_code == 400
    assert cliente.post(f"/v1/alunos/{LUIS}/rostos", content=b"texto", headers=SITE).status_code == 422


# ------------------------------------------------ /v1/alunos/{id}/biometria


def test_delete_sem_segredo_401(ctx):
    cliente, *_ = ctx
    assert cliente.delete(f"/v1/alunos/{LUIS}/biometria").status_code == 401


def test_delete_biometria_devolve_removidos(ctx):
    cliente, rec, _, conn = ctx
    rec.proximos = [rosto(v(1, 0, 0))]
    cliente.post(f"/v1/alunos/{LUIS}/rostos", content=jpeg(), headers=SITE)
    cliente.post(f"/v1/alunos/{LUIS}/rostos", content=jpeg(), headers=SITE)
    cliente.post(f"/v1/alunos/{ANA}/rostos", content=jpeg(), headers=SITE)

    r = cliente.delete(f"/v1/alunos/{LUIS}/biometria", headers=SITE)
    assert r.status_code == 200 and r.json() == {"removidos": 2}
    assert banco.contar_rostos(conn, LUIS) == 0
    assert banco.contar_rostos(conn, ANA) == 1
    assert cliente.delete(f"/v1/alunos/{LUIS}/biometria", headers=SITE).json() == {"removidos": 0}


def test_delete_com_uuid_invalido_422(ctx):
    cliente, *_ = ctx
    r = cliente.delete("/v1/alunos/nao-e-uuid/biometria", headers=SITE)
    assert r.status_code == 422 and r.json() == {"erro": "aluno_id_invalido"}


# ----------------------------------------------------------------- /v1/saude


def test_saude_sem_auth_e_sem_dados_pessoais(ctx):
    cliente, rec, _, _ = ctx
    rec.proximos = [rosto(v(1, 0, 0))]
    cliente.post(f"/v1/alunos/{LUIS}/rostos", content=jpeg(), headers=SITE)
    r = cliente.get("/v1/saude")
    assert r.status_code == 200
    assert r.json() == {"modelo": "falso", "alunos": 1, "rostos": 1, "pendentes": 0}
    assert LUIS not in r.text


def test_nao_expoe_documentacao_automatica(ctx):
    cliente, *_ = ctx
    for caminho in ("/docs", "/redoc", "/openapi.json"):
        assert cliente.get(caminho).status_code == 404


def test_segredos_vazios_recusam_tudo(tmp_path, monkeypatch):
    monkeypatch.setattr(banco.config, "DIR_FACES", tmp_path)
    conn = db.conectar(":memory:")
    banco.criar_esquema(conn)
    servico = Servico(lambda: conn, ReconhecedorFalso(), Portal())
    with pytest.raises(ValueError):
        criar_api(servico, "", SEGREDO_TERMINAL)
    with pytest.raises(ValueError):
        criar_api(servico, SEGREDO_SITE, "")
    conn.close()


# ------------------------------------------------------------------- CORS

SITE_ORIGEM = "https://app.progressivebjj.com.br"


@pytest.fixture
def cliente_cors(tmp_path, monkeypatch):
    monkeypatch.setattr(banco.config, "DIR_FACES", tmp_path)
    conn = db.conectar(":memory:")
    banco.criar_esquema(conn)
    servico = Servico(lambda: conn, ReconhecedorFalso(), Portal())
    app = criar_api(
        servico, SEGREDO_SITE, SEGREDO_TERMINAL, agora_unix=lambda: AGORA, origens_permitidas=(SITE_ORIGEM,)
    )
    yield TestClient(app)
    conn.close()


def test_cors_preflight_da_origem_do_site_e_liberado_sem_credencial(cliente_cors):
    r = cliente_cors.options(
        "/v1/reconhecer",
        headers={
            "Origin": SITE_ORIGEM,
            "Access-Control-Request-Method": "POST",
            "Access-Control-Request-Headers": "authorization,content-type",
        },
    )
    assert r.status_code == 200
    assert r.headers["access-control-allow-origin"] == SITE_ORIGEM
    assert "authorization" in r.headers["access-control-allow-headers"].lower()
    assert "access-control-allow-credentials" not in r.headers


def test_cors_resposta_real_leva_o_cabecalho_da_origem(cliente_cors):
    r = cliente_cors.get("/v1/saude", headers={"Origin": SITE_ORIGEM})
    assert r.headers["access-control-allow-origin"] == SITE_ORIGEM


def test_cors_origem_desconhecida_nao_e_liberada(cliente_cors):
    r = cliente_cors.options(
        "/v1/reconhecer",
        headers={"Origin": "https://malicioso.example", "Access-Control-Request-Method": "POST"},
    )
    assert "access-control-allow-origin" not in r.headers
    r = cliente_cors.get("/v1/saude", headers={"Origin": "https://malicioso.example"})
    assert "access-control-allow-origin" not in r.headers


def test_cors_nao_expoe_o_segredo_do_site_nem_o_delete(cliente_cors):
    r = cliente_cors.options(
        "/v1/alunos/" + LUIS + "/biometria",
        headers={
            "Origin": SITE_ORIGEM,
            "Access-Control-Request-Method": "DELETE",
            "Access-Control-Request-Headers": "x-facial-secret",
        },
    )
    assert r.status_code == 400  # preflight recusado: metodo e cabecalho fora da lista


def test_sem_origens_configuradas_nao_ha_cabecalho_cors(ctx):
    cliente, *_ = ctx
    r = cliente.get("/v1/saude", headers={"Origin": SITE_ORIGEM})
    assert "access-control-allow-origin" not in r.headers
