"""Token de terminal: o portal gera, a VPS so valida.

Formato (contrato com o portal): `v2.<academia_id>.<terminal_id>.<exp_unix>.<hex>`, onde `academia_id` sao 32 hex
minusculos (o UUID da academia sem hifens) e `hex` e o HMAC-SHA256 (hexadecimal minusculo) de
`v2.<academia_id>.<terminal_id>.<exp_unix>` com `SEGREDO_TERMINAL`. Valido enquanto `agora < exp_unix`.

A academia vai DENTRO do token assinado: um terminal so reconhece (e so ve nao identificados de) a propria academia.
O formato antigo (`v1`, sem academia) deixou de valer: com varias academias ele deixaria um terminal enxergar todas.

Uma chave dentro do JavaScript do navegador nao seria segredo; por isso o navegador recebe um token de vida curta,
amarrado a uma academia e a um terminal, e a VPS nunca precisa de sessao nem de banco para conferi-lo.
"""

from __future__ import annotations

import hashlib
import hmac
import re
from typing import NamedTuple

VERSAO = "v2"
VALIDADE_PADRAO_S = 43200
#: Academia nº 1 (a do dono do SaaS): o mesmo id fixo do portal, sem hifens. Usada so como padrao interno e nos testes.
ACADEMIA_PADRAO = "00000000000000000000000000000001"
_TERMINAL_ID = re.compile(r"^[A-Za-z0-9_-]{1,32}$")
_ACADEMIA_ID = re.compile(r"^[0-9a-f]{32}$")


class Credencial(NamedTuple):
    academia_id: str
    terminal_id: str


def academia_valida(academia_id: object) -> bool:
    return isinstance(academia_id, str) and _ACADEMIA_ID.fullmatch(academia_id) is not None


def _assinar(segredo: str, mensagem: str) -> str:
    return hmac.new(segredo.encode("utf-8"), mensagem.encode("utf-8"), hashlib.sha256).hexdigest()


def gerar_token(
    segredo: str,
    terminal_id: str,
    agora: int,
    validade_s: int = VALIDADE_PADRAO_S,
    academia_id: str = ACADEMIA_PADRAO,
) -> str:
    if not _TERMINAL_ID.fullmatch(terminal_id):
        raise ValueError("terminal_id invalido")
    if not academia_valida(academia_id):
        raise ValueError("academia_id invalido")
    mensagem = f"{VERSAO}.{academia_id}.{terminal_id}.{agora + validade_s}"
    return f"{mensagem}.{_assinar(segredo, mensagem)}"


def validar_token(segredo: str, token: str, agora: int) -> Credencial | None:
    """Devolve a `Credencial` (academia e terminal) se o token for autentico e vigente; senao `None`."""
    partes = token.split(".") if isinstance(token, str) else []
    if len(partes) != 5:
        return None
    versao, academia_id, terminal_id, exp_txt, assinatura = partes
    if versao != VERSAO or not academia_valida(academia_id) or not _TERMINAL_ID.fullmatch(terminal_id):
        return None
    if not (exp_txt.isascii() and exp_txt.isdigit()):
        return None

    esperado = _assinar(segredo, f"{versao}.{academia_id}.{terminal_id}.{exp_txt}")
    if not hmac.compare_digest(esperado.encode("ascii"), assinatura.encode("utf-8")):
        return None
    if agora >= int(exp_txt):
        return None
    return Credencial(academia_id, terminal_id)
