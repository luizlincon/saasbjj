"""API HTTP da VPS: oito rotas, nenhuma regra de negocio.

Dois tipos de credencial, de proposito separados:

- `Authorization: Bearer <token>`: o navegador do terminal. Token HMAC de vida
  curta emitido pelo portal; so serve para `/v1/reconhecer` e `/v1/contexto`.
- `X-Facial-Secret`: o servidor do portal. Segredo compartilhado; so serve para
  cadastrar e excluir biometria.

Todo erro sai como `{"erro": "<codigo>"}`. Corpo de imagem e lido com limite
antes de decodificar, e o tamanho declarado no cabecalho do JPEG e conferido
antes de o OpenCV alocar memoria: lixo no upload vira 400/413/422, nunca 500.
Os quadros da camera nao sao gravados; so o cadastro grava recortes.
"""

from __future__ import annotations

import hmac
import json
import re
import time
import uuid
from typing import Callable

import cv2
import numpy as np
from fastapi import Depends, FastAPI, Header, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse

from app import config
from app.vps import tokens
from app.vps.servico import ErroCadastro, Servico

_ID_DESCONHECIDO = re.compile(r"^[0-9a-f]{32}$")

#: Acima disso o JPEG e recusado sem decodificar (75 MB de BGR no pior caso).
MAX_PIXELS = 25_000_000


class ErroApi(Exception):
    def __init__(self, status: int, erro: str):
        super().__init__(erro)
        self.status = status
        self.erro = erro


def _iguais(recebido: str | None, esperado: str) -> bool:
    if not recebido or not esperado:
        return False
    return hmac.compare_digest(recebido.encode("utf-8"), esperado.encode("utf-8"))


def dimensoes_jpeg(dados: bytes) -> tuple[int, int] | None:
    """Largura e altura lidas do cabecalho SOF, sem decodificar a imagem."""
    if dados[:3] != b"\xff\xd8\xff":
        return None
    i = 2
    n = len(dados)
    while i + 4 <= n:
        if dados[i] != 0xFF:
            return None
        marcador = dados[i + 1]
        if marcador == 0xFF:  # preenchimento
            i += 1
            continue
        if marcador in (0x01, 0xD8, 0xD9) or 0xD0 <= marcador <= 0xD7:
            i += 2
            continue
        tamanho = int.from_bytes(dados[i + 2 : i + 4], "big")
        if marcador == 0xDA:  # inicio dos dados sem ter visto SOF
            return None
        if 0xC0 <= marcador <= 0xCF and marcador not in (0xC4, 0xC8, 0xCC):
            if i + 9 > n:
                return None
            altura = int.from_bytes(dados[i + 5 : i + 7], "big")
            largura = int.from_bytes(dados[i + 7 : i + 9], "big")
            return largura, altura
        if tamanho < 2:
            return None
        i += 2 + tamanho
    return None


def decodificar_jpeg(corpo: bytes) -> np.ndarray:
    dimensoes = dimensoes_jpeg(corpo)
    if dimensoes is None or dimensoes[0] <= 0 or dimensoes[1] <= 0 or dimensoes[0] * dimensoes[1] > MAX_PIXELS:
        raise ErroApi(422, "imagem_invalida")
    try:
        frame = cv2.imdecode(np.frombuffer(corpo, np.uint8), cv2.IMREAD_COLOR)
    except cv2.error:
        frame = None
    if frame is None:
        raise ErroApi(422, "imagem_invalida")
    return frame


def criar_api(
    servico: Servico,
    segredo_site: str,
    segredo_terminal: str,
    agora_unix: Callable[[], int] = lambda: int(time.time()),
    origens_permitidas: tuple[str, ...] = (),
) -> FastAPI:
    if not segredo_site or not segredo_terminal:
        raise ValueError("segredo_site e segredo_terminal sao obrigatorios")

    # Sem /docs, /redoc e /openapi.json: nada de mapa da API para quem so bate na porta.
    app = FastAPI(title="facial-vps", docs_url=None, redoc_url=None, openapi_url=None)
    app.state.servico = servico

    # CORS so para o navegador do terminal (site e servico em dominios diferentes).
    # Sem cookies (`allow_credentials` falso) e sem `X-Facial-Secret` na lista: o
    # segredo do site nunca deve sair de servidor para servidor. Sem origens
    # configuradas o middleware nem e instalado.
    if origens_permitidas:
        app.add_middleware(
            CORSMiddleware,
            allow_origins=list(origens_permitidas),
            allow_methods=["POST", "GET", "PUT"],
            allow_headers=["Authorization", "Content-Type"],
            allow_credentials=False,
            max_age=600,
        )

    @app.exception_handler(ErroApi)
    async def _erro_api(_: Request, erro: ErroApi) -> JSONResponse:
        return JSONResponse({"erro": erro.erro}, status_code=erro.status)

    # ---------------------------------------------------------- dependencias

    def exigir_terminal(authorization: str | None = Header(default=None)) -> str:
        esquema, _, token = (authorization or "").partition(" ")
        if esquema.lower() != "bearer" or not token:
            raise ErroApi(401, "nao_autorizado")
        terminal_id = tokens.validar_token(segredo_terminal, token.strip(), agora_unix())
        if terminal_id is None:
            raise ErroApi(401, "nao_autorizado")
        return terminal_id

    def exigir_segredo_site(x_facial_secret: str | None = Header(default=None)) -> None:
        if not _iguais(x_facial_secret, segredo_site):
            raise ErroApi(401, "nao_autorizado")

    def aluno_valido(aluno_id: str) -> str:
        try:
            parsed = uuid.UUID(aluno_id)
        except ValueError:
            raise ErroApi(422, "aluno_id_invalido") from None
        if str(parsed) != aluno_id.lower():  # so a forma canonica com hifens
            raise ErroApi(422, "aluno_id_invalido")
        return str(parsed)

    async def corpo_limitado(request: Request) -> bytes:
        limite = config.LIMITE_UPLOAD_BYTES
        declarado = request.headers.get("content-length", "")
        if declarado.isdigit() and int(declarado) > limite:
            raise ErroApi(413, "corpo_grande_demais")
        partes: list[bytes] = []
        total = 0
        async for pedaco in request.stream():
            total += len(pedaco)
            if total > limite:
                raise ErroApi(413, "corpo_grande_demais")
            partes.append(pedaco)
        corpo = b"".join(partes)
        if not corpo:
            raise ErroApi(400, "corpo_vazio")
        return corpo

    # ----------------------------------------------------------------- rotas
    # Rotas sincronas de proposito: a inferencia bloqueia e roda no threadpool.

    @app.post("/v1/reconhecer")
    def reconhecer(terminal_id: str = Depends(exigir_terminal), corpo: bytes = Depends(corpo_limitado)):
        frame = decodificar_jpeg(corpo)
        return servico.processar(terminal_id, frame, time.monotonic())

    @app.put("/v1/contexto")
    def contexto(terminal_id: str = Depends(exigir_terminal), corpo: bytes = Depends(corpo_limitado)):
        """Alunos matriculados na turma da hora, enviados pelo portal. So desempatam o reconhecimento."""
        try:
            dados = json.loads(corpo)
        except ValueError:
            raise ErroApi(400, "corpo_invalido") from None
        alunos = dados.get("alunos") if isinstance(dados, dict) else None
        if not isinstance(alunos, list) or len(alunos) > 1000:
            raise ErroApi(422, "contexto_invalido")
        ids: list[str] = []
        for item in alunos:
            if not isinstance(item, str):
                raise ErroApi(422, "aluno_id_invalido")
            ids.append(aluno_valido(item))
        return {"alunos": servico.definir_contexto(terminal_id, ids, time.monotonic())}

    # ------------------------------------------------ pessoas nao identificadas
    # Fotos de quem passou sem ser reconhecido, guardadas por poucas horas para a equipe conferir (ver desconhecidos.py).
    # Mesma credencial do terminal: so a equipe logada no portal recebe o token.

    def id_desconhecido(id_: str) -> str:
        if not _ID_DESCONHECIDO.fullmatch(id_):
            raise ErroApi(422, "id_invalido")
        return id_

    @app.get("/v1/nao-identificados")
    def nao_identificados(_: str = Depends(exigir_terminal)):
        return {"itens": servico.listar_desconhecidos(), "retencao_horas": config.RETENCAO_NAO_IDENTIFICADOS_HORAS}

    @app.get("/v1/nao-identificados/{id_}/foto")
    def foto_nao_identificado(id_: str = Depends(id_desconhecido), _: str = Depends(exigir_terminal)):
        caminho = servico.foto_desconhecido(id_)
        if caminho is None:
            raise ErroApi(404, "nao_encontrado")
        return FileResponse(caminho, media_type="image/jpeg", headers={"Cache-Control": "private, no-store"})

    @app.delete("/v1/nao-identificados/{id_}")
    def excluir_nao_identificado(id_: str = Depends(id_desconhecido), _: str = Depends(exigir_terminal)):
        return {"removido": servico.excluir_desconhecido(id_)}

    @app.post("/v1/alunos/{aluno_id}/rostos")
    def cadastrar_rosto(
        _: None = Depends(exigir_segredo_site),
        aluno_id: str = Depends(aluno_valido),
        corpo: bytes = Depends(corpo_limitado),
    ):
        frame = decodificar_jpeg(corpo)
        try:
            return servico.cadastrar_rosto(aluno_id, frame, config.agora())
        except ErroCadastro as erro:
            raise ErroApi(422, erro.codigo) from None

    @app.delete("/v1/alunos/{aluno_id}/biometria")
    def excluir_biometria(_: None = Depends(exigir_segredo_site), aluno_id: str = Depends(aluno_valido)):
        return {"removidos": servico.excluir(aluno_id)}

    @app.get("/v1/saude")
    def saude():
        return {"modelo": servico.nome_modelo, **servico.estatisticas()}

    return app
