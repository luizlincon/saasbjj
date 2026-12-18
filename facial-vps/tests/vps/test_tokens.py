import hashlib
import hmac

import pytest

from app.vps import tokens

SEGREDO = "segredo-de-teste"
A1 = tokens.ACADEMIA_PADRAO
A2 = "0123456789abcdef0123456789abcdef"


def test_token_valido_devolve_academia_e_terminal():
    token = tokens.gerar_token(SEGREDO, "terminal-01", agora=1000, validade_s=60, academia_id=A2)
    assert tokens.validar_token(SEGREDO, token, agora=1059) == (A2, "terminal-01")


def test_token_vencido_nao_vale():
    token = tokens.gerar_token(SEGREDO, "terminal-01", agora=1000, validade_s=60)
    assert tokens.validar_token(SEGREDO, token, agora=1060) is None
    assert tokens.validar_token(SEGREDO, token, agora=5000) is None


def test_assinatura_adulterada_ou_campo_trocado_nao_vale():
    token = tokens.gerar_token(SEGREDO, "terminal-01", agora=1000, validade_s=60, academia_id=A1)
    prefixo, _, hexa = token.rpartition(".")
    ultimo = "0" if hexa[-1] != "0" else "1"
    assert tokens.validar_token(SEGREDO, f"{prefixo}.{hexa[:-1]}{ultimo}", agora=1001) is None
    assert tokens.validar_token(SEGREDO, token.replace("terminal-01", "terminal-02"), agora=1001) is None
    assert tokens.validar_token(SEGREDO, token.replace(".1060.", ".9999."), agora=1001) is None


def test_trocar_a_academia_do_token_invalida_a_assinatura():
    """Um terminal da academia A nao vira terminal da academia B mexendo no token."""
    token = tokens.gerar_token(SEGREDO, "terminal-01", agora=1000, validade_s=60, academia_id=A1)
    assert tokens.validar_token(SEGREDO, token.replace(A1, A2), agora=1001) is None


def test_segredo_errado_nao_vale():
    token = tokens.gerar_token(SEGREDO, "terminal-01", agora=1000, validade_s=60)
    assert tokens.validar_token("outro-segredo", token, agora=1001) is None


def test_formato_antigo_sem_academia_nao_vale_mais():
    base = "v1.terminal-01.2000"
    hexa = hmac.new(SEGREDO.encode(), base.encode(), hashlib.sha256).hexdigest()
    assert tokens.validar_token(SEGREDO, f"{base}.{hexa}", agora=1) is None


def test_lixo_nunca_vale():
    assert tokens.validar_token(SEGREDO, "", agora=1) is None
    assert tokens.validar_token(SEGREDO, "semponto", agora=1) is None
    assert tokens.validar_token(SEGREDO, f"v2.{A1}.terminal.100", agora=1) is None
    assert tokens.validar_token(SEGREDO, f"v2.{A1}.terminal-01.naoenumero.abcd", agora=1) is None
    assert tokens.validar_token(SEGREDO, f"v3.{A1}.terminal-01.2000.abcd", agora=1) is None
    assert tokens.validar_token(SEGREDO, "v2.nao-e-uma-academia.terminal-01.2000.abcd", agora=1) is None


@pytest.mark.parametrize("ruim", ["", "a b", "a.b", "x" * 33, "ç"])
def test_terminal_id_invalido_nao_gera_token(ruim):
    with pytest.raises(ValueError):
        tokens.gerar_token(SEGREDO, ruim, agora=1000)


@pytest.mark.parametrize("ruim", ["", "ABCDEF0123456789ABCDEF0123456789", "0123", "00000000-0000-0000-0000-000000000001"])
def test_academia_invalida_nao_gera_token(ruim):
    with pytest.raises(ValueError):
        tokens.gerar_token(SEGREDO, "terminal-01", agora=1000, academia_id=ruim)


def test_validade_padrao_e_doze_horas():
    token = tokens.gerar_token(SEGREDO, "terminal-01", agora=1000)
    assert token.split(".")[3] == str(1000 + 43200)


def test_token_gerado_bate_com_vetor_fixo():
    """Garante o formato do contrato para o lado TypeScript."""
    token = tokens.gerar_token("s", "terminal-01", agora=1000, validade_s=60, academia_id=A2)
    esperado_hex = hmac.new(b"s", f"v2.{A2}.terminal-01.1060".encode(), hashlib.sha256).hexdigest()
    assert token == f"v2.{A2}.terminal-01.1060.{esperado_hex}"
