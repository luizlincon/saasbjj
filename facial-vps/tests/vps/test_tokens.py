import hashlib
import hmac

from app.vps import tokens

SEGREDO = "segredo-de-teste"


def test_token_valido_devolve_terminal():
    token = tokens.gerar_token(SEGREDO, "terminal-01", agora=1000, validade_s=60)
    assert tokens.validar_token(SEGREDO, token, agora=1059) == "terminal-01"


def test_token_expirado_devolve_none():
    token = tokens.gerar_token(SEGREDO, "terminal-01", agora=1000, validade_s=60)
    # exp = 1060: agora == exp ja e invalido
    assert tokens.validar_token(SEGREDO, token, agora=1060) is None
    assert tokens.validar_token(SEGREDO, token, agora=5000) is None


def test_assinatura_adulterada_devolve_none():
    token = tokens.gerar_token(SEGREDO, "terminal-01", agora=1000, validade_s=60)
    prefixo, hexa = token.rsplit(".", 1)
    ultimo = "0" if hexa[-1] != "0" else "1"
    assert tokens.validar_token(SEGREDO, f"{prefixo}.{hexa[:-1]}{ultimo}", agora=1001) is None
    # trocar o terminal ou a expiracao sem reassinar tambem invalida
    assert tokens.validar_token(SEGREDO, token.replace("terminal-01", "terminal-02"), agora=1001) is None
    assert tokens.validar_token(SEGREDO, token.replace(".1060.", ".9999."), agora=1001) is None


def test_segredo_errado_devolve_none():
    token = tokens.gerar_token(SEGREDO, "terminal-01", agora=1000, validade_s=60)
    assert tokens.validar_token("outro-segredo", token, agora=1001) is None


def test_formato_invalido_devolve_none():
    assert tokens.validar_token(SEGREDO, "", agora=1) is None
    assert tokens.validar_token(SEGREDO, "semponto", agora=1) is None
    assert tokens.validar_token(SEGREDO, "v1.terminal.100", agora=1) is None
    assert tokens.validar_token(SEGREDO, "v2.terminal-01.2000.abcd", agora=1) is None
    assert tokens.validar_token(SEGREDO, "v1.terminal-01.naoenumero.abcd", agora=1) is None
    # terminal_id com ponto vira campos a mais: formato invalido, mesmo assinado
    mensagem = "v1.term.inal.2000"
    hexa = hmac.new(SEGREDO.encode(), mensagem.encode(), hashlib.sha256).hexdigest()
    assert tokens.validar_token(SEGREDO, f"{mensagem}.{hexa}", agora=1) is None


def test_gerar_recusa_terminal_id_invalido():
    for ruim in ("", "com.ponto", "espaco aqui", "x" * 33):
        try:
            tokens.gerar_token(SEGREDO, ruim, agora=1000)
        except ValueError:
            continue
        raise AssertionError(f"aceitou terminal_id invalido: {ruim!r}")


def test_validade_padrao_e_doze_horas():
    token = tokens.gerar_token(SEGREDO, "terminal-01", agora=1000)
    assert token.split(".")[2] == str(1000 + 43200)


def test_token_gerado_bate_com_vetor_fixo():
    """Garante o formato do contrato para o lado TypeScript."""
    token = tokens.gerar_token("s", "terminal-01", agora=1000, validade_s=60)
    esperado_hex = hmac.new(b"s", b"v1.terminal-01.1060", hashlib.sha256).hexdigest()
    assert token == f"v1.terminal-01.1060.{esperado_hex}"
