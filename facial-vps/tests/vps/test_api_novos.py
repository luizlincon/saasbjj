"""API: formatos de imagem, limites de pixels, 409/422 do cadastro e 503 de fila cheia."""

import cv2
import numpy as np
import pytest

from app import config
from app.vps import api as api_mod
from app.vps import banco
from app.vps.servico import ServicoOcupado
from tests.vps.fakes import rosto, v
from tests.vps.test_api import ANA, LUIS, SITE, bearer, ctx, jpeg  # noqa: F401 - `ctx` e fixture


def imagem(ext, largura=64, altura=48) -> bytes:
    ok, buf = cv2.imencode(ext, np.full((altura, largura, 3), 100, np.uint8))
    if not ok:
        pytest.skip(f"OpenCV sem suporte a {ext}")
    return buf.tobytes()


# ------------------------------------------------------ PNG e WEBP no cadastro


def test_dimensoes_de_png_e_webp_sem_decodificar():
    assert api_mod.dimensoes_png(imagem(".png", 64, 48)) == (64, 48)
    assert api_mod.dimensoes_png(b"\x89PNG\r\n\x1a\n" + b"0" * 50) is None
    assert api_mod.dimensoes_webp(imagem(".webp", 64, 48)) in {(64, 48)}
    assert api_mod.dimensoes_webp(b"RIFF" + b"0" * 60) is None


def test_cadastro_aceita_png_e_webp(ctx):
    cliente, rec, _, conn = ctx
    rec.proximos = [rosto(v(1, 0, 0))]
    for ext in (".png", ".webp", ".jpg"):
        r = cliente.post(f"/v1/alunos/{LUIS}/rostos", content=imagem(ext), headers=SITE)
        assert r.status_code == 200, (ext, r.text)
    assert banco.contar_rostos(conn, LUIS) == 3


def test_reconhecer_continua_so_jpeg(ctx):
    cliente, *_ = ctx
    r = cliente.post("/v1/reconhecer", content=imagem(".png"), headers=bearer())
    assert (r.status_code, r.json()["erro"]) == (422, "imagem_invalida")


def test_png_falso_no_cadastro_e_422(ctx):
    cliente, rec, *_ = ctx
    rec.proximos = [rosto(v(1, 0, 0))]
    r = cliente.post(f"/v1/alunos/{LUIS}/rostos", content=b"\x89PNG\r\n\x1a\n" + b"0" * 50, headers=SITE)
    assert (r.status_code, r.json()["erro"]) == (422, "imagem_invalida")


# ------------------------------------------------------ limites de pixels


def test_limite_de_pixels_do_reconhecer_e_do_cadastro(ctx, monkeypatch):
    cliente, rec, *_ = ctx
    rec.proximos = [rosto(v(1, 0, 0))]
    monkeypatch.setattr(config, "MAX_PIXELS_RECONHECER", 1000)  # a imagem de teste tem 3072 px
    r = cliente.post("/v1/reconhecer", content=jpeg(), headers=bearer())
    assert (r.status_code, r.json()["erro"]) == (413, "imagem_grande_demais")
    assert r.json()["mensagem"]
    # o cadastro tem limite proprio
    assert cliente.post(f"/v1/alunos/{LUIS}/rostos", content=jpeg(), headers=SITE).status_code == 200
    monkeypatch.setattr(config, "MAX_PIXELS_CADASTRO", 1000)
    r = cliente.post(f"/v1/alunos/{LUIS}/rostos", content=jpeg(), headers=SITE)
    assert (r.status_code, r.json()["erro"]) == (413, "imagem_grande_demais")


def test_padroes_de_pixels_cobrem_1080p_e_12mp():
    assert config.MAX_PIXELS_RECONHECER >= 1920 * 1080
    assert config.MAX_PIXELS_CADASTRO >= 4000 * 3000


# ------------------------------------------------------ erros do cadastro


def test_cadastro_duplicado_devolve_409_sem_revelar_o_outro_aluno(ctx):
    cliente, rec, _, conn = ctx
    rec.proximos = [rosto(v(1, 0, 0))]
    assert cliente.post(f"/v1/alunos/{LUIS}/rostos", content=jpeg(), headers=SITE).status_code == 200
    r = cliente.post(f"/v1/alunos/{ANA}/rostos", content=jpeg(), headers=SITE)
    assert r.status_code == 409
    assert r.json()["erro"] == "rosto_parecido_com_outro_aluno"
    assert "parecido" in r.json()["mensagem"] and LUIS not in r.text
    assert banco.contar_rostos(conn, ANA) == 0


def test_cadastro_de_qualidade_ruim_devolve_422_com_mensagem(ctx):
    cliente, rec, *_ = ctx
    rec.proximos = [rosto(v(1, 0, 0), recorte=np.full((112, 112, 3), 128, np.uint8))]
    r = cliente.post(f"/v1/alunos/{LUIS}/rostos", content=jpeg(), headers=SITE)
    assert r.status_code == 422 and r.json()["erro"] == "imagem_borrada"
    assert "borrada" in r.json()["mensagem"]


def test_cadastro_cheio_substitui_e_informa(ctx, monkeypatch):
    cliente, rec, _, conn = ctx
    monkeypatch.setattr(config, "VETORES_MAX_POR_ALUNO", 2)
    corpos = []
    for vetor in (v(1, 0, 0), v(1, 0.1, 0), v(1, 0.2, 0)):
        rec.proximos = [rosto(vetor)]
        corpos.append(cliente.post(f"/v1/alunos/{LUIS}/rostos", content=jpeg(), headers=SITE).json())
    assert corpos == [{"rostos": 1}, {"rostos": 2}, {"rostos": 2, "substituidos": 1}]


# ------------------------------------------------------ 503 com Retry-After


def test_fila_cheia_devolve_503_com_retry_after(ctx, monkeypatch):
    cliente, rec, *_ = ctx
    servico = cliente.app.state.servico

    def ocupado(*a, **k):
        raise ServicoOcupado()

    monkeypatch.setattr(servico, "processar", ocupado)
    r = cliente.post("/v1/reconhecer", content=jpeg(), headers=bearer())
    assert r.status_code == 503
    assert r.json()["erro"] == "servico_ocupado"
    assert r.headers["retry-after"] == str(config.RETRY_AFTER_SEGUNDOS)

    monkeypatch.setattr(servico, "cadastrar_rosto", ocupado)
    r = cliente.post(f"/v1/alunos/{LUIS}/rostos", content=jpeg(), headers=SITE)
    assert r.status_code == 503 and r.headers["retry-after"]


# ------------------------------------------------------------ varias academias


def test_cadastro_sem_a_academia_do_portal_e_recusado(ctx):
    cliente, rec, _, conn = ctx
    rec.proximos = [rosto(v(1, 0, 0))]
    r = cliente.post(f"/v1/alunos/{LUIS}/rostos", content=jpeg(), headers={"X-Facial-Secret": SITE["X-Facial-Secret"]})
    assert (r.status_code, r.json()["erro"]) == (422, "academia_id_invalida")
    assert banco.contar_rostos(conn) == 0
    r = cliente.delete(f"/v1/alunos/{LUIS}/biometria", headers={"X-Facial-Secret": SITE["X-Facial-Secret"], "X-Academia-Id": "xx"})
    assert (r.status_code, r.json()["erro"]) == (422, "academia_id_invalida")


def test_terminal_de_uma_academia_nao_ve_nao_identificados_de_outra(ctx):
    cliente, rec, _, conn = ctx
    from app.vps import desconhecidos
    from app.vps.tokens import gerar_token
    from tests.vps.test_api import AGORA, SEGREDO_TERMINAL

    outra = "0123456789abcdef0123456789abcdef"
    desconhecidos.registrar(conn, np.zeros((112, 112, 3), np.uint8), v(0, 0, 1), "falso", "t1", academia_id=outra)
    meu = {"Authorization": f"Bearer {gerar_token(SEGREDO_TERMINAL, 'terminal-01', AGORA, 3600)}"}
    de_la = {"Authorization": f"Bearer {gerar_token(SEGREDO_TERMINAL, 'terminal-01', AGORA, 3600, outra)}"}
    assert cliente.get("/v1/nao-identificados", headers=meu).json()["itens"] == []
    itens = cliente.get("/v1/nao-identificados", headers=de_la).json()["itens"]
    assert len(itens) == 1
    assert cliente.get(f"/v1/nao-identificados/{itens[0]['id']}/foto", headers=meu).status_code == 404
    assert cliente.delete(f"/v1/nao-identificados/{itens[0]['id']}", headers=meu).json() == {"removido": False}
