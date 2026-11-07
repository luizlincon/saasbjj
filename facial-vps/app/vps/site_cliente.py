"""Chamada da VPS ao portal (`/api/public/facial-match`).

Stdlib pura (urllib): o servico nao precisa de cliente HTTP em producao. O
segredo vai no cabecalho `x-facial-secret` e nunca e escrito em log.
"""

from __future__ import annotations

import json
import urllib.request


def enviar_match(url: str, segredo: str, payload: dict, timeout: float = 5.0) -> dict:
    """POST do payload (camelCase do contrato) ao portal.

    Devolve o JSON da resposta (`{} ` se vier algo que nao e JSON objeto).
    Levanta `OSError` para qualquer falha de rede ou status fora de 2xx;
    quem chama decide enfileirar. `HTTPError` do urllib ja e `OSError`.
    """
    if not url.lower().startswith(("http://", "https://")):
        raise ValueError("URL do portal precisa ser http(s)")

    requisicao = urllib.request.Request(
        url,
        data=json.dumps(payload, ensure_ascii=False).encode("utf-8"),
        headers={"Content-Type": "application/json", "x-facial-secret": segredo},
        method="POST",
    )
    with urllib.request.urlopen(requisicao, timeout=timeout) as resposta:
        if not 200 <= resposta.status < 300:
            raise OSError(f"HTTP {resposta.status}")
        bruto = resposta.read()

    try:
        corpo = json.loads(bruto)
    except ValueError:
        return {}
    return corpo if isinstance(corpo, dict) else {}
