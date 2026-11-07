import io
import json
import urllib.error

import pytest

from app.vps import site_cliente


class RespostaFalsa:
    def __init__(self, status=200, corpo=b"{}"):
        self.status = status
        self._corpo = corpo

    def read(self):
        return self._corpo

    def __enter__(self):
        return self

    def __exit__(self, *args):
        return False


def instalar(monkeypatch, resposta=None, erro=None):
    capturado = {}

    def falso(requisicao, timeout=None):
        capturado["req"] = requisicao
        capturado["timeout"] = timeout
        if erro:
            raise erro
        return resposta

    monkeypatch.setattr(site_cliente.urllib.request, "urlopen", falso)
    return capturado


def test_envia_json_com_segredo_e_devolve_corpo(monkeypatch):
    cap = instalar(monkeypatch, RespostaFalsa(200, b'{"status": "PRESENCA_REGISTRADA", "primeiroNome": "Luis"}'))
    saida = site_cliente.enviar_match("http://127.0.0.1:3100/x", "meu-segredo", {"studentId": "abc"}, timeout=3.0)

    assert saida == {"status": "PRESENCA_REGISTRADA", "primeiroNome": "Luis"}
    req = cap["req"]
    assert req.get_method() == "POST"
    assert req.get_header("X-facial-secret") == "meu-segredo"
    assert req.get_header("Content-type") == "application/json"
    assert json.loads(req.data) == {"studentId": "abc"}
    assert cap["timeout"] == 3.0


def test_resposta_nao_2xx_levanta_oserror(monkeypatch):
    instalar(monkeypatch, RespostaFalsa(503, b"{}"))
    with pytest.raises(OSError):
        site_cliente.enviar_match("http://127.0.0.1:3100/x", "s", {})


def test_erro_http_do_urllib_e_oserror(monkeypatch):
    erro = urllib.error.HTTPError("http://x", 401, "nao", {}, io.BytesIO(b""))
    instalar(monkeypatch, erro=erro)
    with pytest.raises(OSError):
        site_cliente.enviar_match("http://127.0.0.1:3100/x", "s", {})


def test_corpo_que_nao_e_json_vira_dict_vazio(monkeypatch):
    instalar(monkeypatch, RespostaFalsa(200, b"<html>"))
    assert site_cliente.enviar_match("http://127.0.0.1:3100/x", "s", {}) == {}


def test_recusa_esquema_que_nao_e_http(monkeypatch):
    instalar(monkeypatch, RespostaFalsa())
    with pytest.raises(ValueError):
        site_cliente.enviar_match("file:///etc/passwd", "s", {})
