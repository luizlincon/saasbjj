"""Token de terminal: o portal gera, a VPS so valida.

Formato (contrato com o portal): `v1.<terminal_id>.<exp_unix>.<hex>`, onde
`hex` e o HMAC-SHA256 (hexadecimal minusculo) de `v1.<terminal_id>.<exp_unix>`
com `SEGREDO_TERMINAL`. Valido enquanto `agora < exp_unix`.

Uma chave dentro do JavaScript do navegador nao seria segredo; por isso o
navegador recebe um token de vida curta, amarrado a um terminal, e a VPS nunca
precisa de sessao nem de banco para conferi-lo.
"""

from __future__ import annotations

import hashlib
import hmac
import re

VERSAO = "v1"
VALIDADE_PADRAO_S = 43200
_TERMINAL_ID = re.compile(r"^[A-Za-z0-9_-]{1,32}$")


def _assinar(segredo: str, mensagem: str) -> str:
    return hmac.new(segredo.encode("utf-8"), mensagem.encode("utf-8"), hashlib.sha256).hexdigest()


def gerar_token(segredo: str, terminal_id: str, agora: int, validade_s: int = VALIDADE_PADRAO_S) -> str:
    if not _TERMINAL_ID.fullmatch(terminal_id):
        raise ValueError("terminal_id invalido")
    mensagem = f"{VERSAO}.{terminal_id}.{agora + validade_s}"
    return f"{mensagem}.{_assinar(segredo, mensagem)}"


def validar_token(segredo: str, token: str, agora: int) -> str | None:
    """Devolve o `terminal_id` se o token for autentico e vigente; senao `None`."""
    partes = token.split(".") if isinstance(token, str) else []
    if len(partes) != 4:
        return None
    versao, terminal_id, exp_txt, assinatura = partes
    if versao != VERSAO or not _TERMINAL_ID.fullmatch(terminal_id):
        return None
    if not (exp_txt.isascii() and exp_txt.isdigit()):
        return None

    esperado = _assinar(segredo, f"{versao}.{terminal_id}.{exp_txt}")
    if not hmac.compare_digest(esperado.encode("ascii"), assinatura.encode("utf-8")):
        return None
    if agora >= int(exp_txt):
        return None
    return terminal_id
