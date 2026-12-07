import numpy as np
import pytest

from app import config
from app.vps import qualidade
from tests.vps.fakes import rosto, v


def kps_frontal():
    # olhos, nariz (centralizado), cantos da boca
    return np.array([[40, 50], [72, 50], [56, 70], [44, 90], [68, 90]], dtype=np.float32)


def kps_de_lado(deslocamento):
    k = kps_frontal()
    k[2, 0] += deslocamento
    return k


def test_rosto_bom_passa():
    assert qualidade.avaliar(rosto(v(1, 0, 0), det_score=0.95, kps=kps_frontal())) is None


def test_sem_metricas_nao_recusa():
    """Detector sem det_score/pontos (ou fake) nao e motivo de recusa."""
    assert qualidade.avaliar(rosto(v(1, 0, 0))) is None


def test_largura_usa_o_maior_entre_piso_e_cadastro(monkeypatch):
    assert qualidade.avaliar(rosto(v(1, 0, 0), largura=159)) == "rosto_pequeno"
    assert qualidade.avaliar(rosto(v(1, 0, 0), largura=160)) is None
    monkeypatch.setattr(config, "LARGURA_MIN_CADASTRO", 50)  # nao pode baixar do piso LARGURA_MIN_ROSTO
    assert qualidade.largura_minima_cadastro() == config.LARGURA_MIN_ROSTO
    monkeypatch.setattr(config, "LARGURA_MIN_CADASTRO", 300)
    assert qualidade.avaliar(rosto(v(1, 0, 0), largura=250)) == "rosto_pequeno"


def test_det_score_baixo():
    assert qualidade.avaliar(rosto(v(1, 0, 0), det_score=0.69)) == "deteccao_fraca"
    assert qualidade.avaliar(rosto(v(1, 0, 0), det_score=0.7)) is None


def test_yaw_estimado_e_limite():
    assert qualidade.yaw_graus(kps_frontal()) == pytest.approx(0.0, abs=1e-6)
    assert abs(qualidade.yaw_graus(kps_de_lado(16))) > 25  # nariz muito deslocado
    assert qualidade.yaw_graus(None) is None
    assert qualidade.avaliar(rosto(v(1, 0, 0), kps=kps_de_lado(16))) == "rosto_de_lado"
    assert qualidade.avaliar(rosto(v(1, 0, 0), kps=kps_de_lado(-16))) == "rosto_de_lado"
    assert qualidade.avaliar(rosto(v(1, 0, 0), kps=kps_de_lado(4))) is None


def test_nitidez_baixa_e_borrada():
    borrada = np.full((112, 112, 3), 128, np.uint8)  # liso: variancia do Laplaciano ~0
    assert qualidade.nitidez(borrada) < 1
    assert qualidade.avaliar(rosto(v(1, 0, 0), recorte=borrada)) == "imagem_borrada"


def test_brilho_extremo():
    rng = np.random.default_rng(1)
    base = rng.integers(0, 30, (112, 112, 3), dtype=np.uint8)
    escura = base
    clara = (255 - base).astype(np.uint8)
    assert qualidade.avaliar(rosto(v(1, 0, 0), recorte=escura)) == "imagem_escura"
    assert qualidade.avaliar(rosto(v(1, 0, 0), recorte=clara)) == "imagem_estourada"


def test_limites_vem_do_ambiente(monkeypatch):
    monkeypatch.setattr(config, "NITIDEZ_MIN_CADASTRO", 1e9)
    assert qualidade.avaliar(rosto(v(1, 0, 0))) == "imagem_borrada"


def test_medir_devolve_metricas_para_o_log():
    m = qualidade.medir(rosto(v(1, 0, 0), det_score=0.9, kps=kps_frontal()))
    assert set(m) == {"largura", "det_score", "yaw", "nitidez", "brilho"}
    assert m["largura"] == 200 and m["yaw"] == 0.0 and m["nitidez"] > 0


def test_toda_recusa_nova_tem_mensagem_em_portugues():
    for codigo in ("deteccao_fraca", "imagem_borrada", "rosto_de_lado", "imagem_escura", "imagem_estourada",
                   "rosto_pequeno", "rosto_parecido_com_outro_aluno"):
        assert qualidade.MENSAGENS[codigo]
