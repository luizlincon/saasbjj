import pytest

from app import config


def test_limiares_dentro_de_faixa_valida():
    assert 0.0 < config.LIMIAR_SIMILARIDADE < 1.0
    assert 0.0 < config.MARGEM_MINIMA < config.LIMIAR_SIMILARIDADE
    assert config.FRAMES_CONCORDANTES >= 2


def test_garantir_diretorios_cria_estrutura(tmp_path, monkeypatch):
    monkeypatch.setattr(config, "DIR_DADOS", tmp_path / "dados")
    monkeypatch.setattr(config, "DIR_FACES", tmp_path / "dados" / "faces")
    monkeypatch.setattr(config, "DIR_NAO_IDENTIFICADOS", tmp_path / "dados" / "nao_identificados")
    config.garantir_diretorios()
    assert config.DIR_FACES.is_dir()
    assert config.DIR_NAO_IDENTIFICADOS.is_dir()


def test_agora_tem_fuso():
    assert config.agora().tzinfo is not None


def test_variavel_de_ambiente_sobrescreve_limiar(monkeypatch):
    """Calibrar na academia nao pode exigir editar codigo."""
    monkeypatch.setenv("LIMIAR_SIMILARIDADE", "0.62")
    assert config.ler_float("LIMIAR_SIMILARIDADE", 0.45) == 0.62


# ---------------------------------------------------------- ORIGENS_PERMITIDAS


def test_ler_origens_aceita_lista_e_tira_barra_final_e_espacos():
    assert config.ler_origens(" https://a.com.br/ , http://localhost:8080 ") == (
        "https://a.com.br",
        "http://localhost:8080",
    )


def test_ler_origens_vazio_e_nenhuma():
    assert config.ler_origens(None) == ()
    assert config.ler_origens("  ,  ") == ()


@pytest.mark.parametrize("ruim", ["*", "a.com.br", "https://a.com.br/caminho"])
def test_ler_origens_recusa_formato_invalido(ruim):
    with pytest.raises(ValueError):
        config.ler_origens(ruim)
