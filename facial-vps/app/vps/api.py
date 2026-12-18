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
from app.vps.servico import ErroCadastro, Servico, ServicoOcupado

_ID_DESCONHECIDO = re.compile(r"^[0-9a-f]{32}$")

#: O limite de pixels (lido do cabecalho, antes de decodificar) vem de `config`:
#: MAX_PIXELS_CADASTRO (12 MP) e MAX_PIXELS_RECONHECER (~2 MP).

_PNG = b"\x89PNG\r\n\x1a\n"


class ErroApi(Exception):
    def __init__(self, status: int, erro: str, mensagem: str | None = None, headers: dict | None = None):
        super().__init__(erro)
        self.status = status
        self.erro = erro
        self.mensagem = mensagem
        self.headers = headers


def _ocupado() -> ErroApi:
    """Fila de inferencia cheia: 503 curto em vez de acumular quadros."""
    return ErroApi(
        503, "servico_ocupado", "Servico ocupado, tente de novo em instantes.", {"Retry-After": str(config.RETRY_AFTER_SEGUNDOS)}
    )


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


def dimensoes_png(dados: bytes) -> tuple[int, int] | None:
    """Largura e altura do chunk IHDR (logo apos a assinatura)."""
    if len(dados) < 24 or dados[:8] != _PNG or dados[12:16] != b"IHDR":
        return None
    return int.from_bytes(dados[16:20], "big"), int.from_bytes(dados[20:24], "big")


def dimensoes_webp(dados: bytes) -> tuple[int, int] | None:
    """Largura e altura do primeiro chunk (VP8X, VP8 ou VP8L)."""
    if len(dados) < 30 or dados[:4] != b"RIFF" or dados[8:12] != b"WEBP":
        return None
    tipo = dados[12:16]
    if tipo == b"VP8X":
        return 1 + int.from_bytes(dados[24:27], "little"), 1 + int.from_bytes(dados[27:30], "little")
    if tipo == b"VP8 ":
        if dados[23:26] != b"\x9d\x01\x2a":
            return None
        return int.from_bytes(dados[26:28], "little") & 0x3FFF, int.from_bytes(dados[28:30], "little") & 0x3FFF
    if tipo == b"VP8L":
        if dados[20] != 0x2F:
            return None
        bits = int.from_bytes(dados[21:25], "little")
        return (bits & 0x3FFF) + 1, ((bits >> 14) & 0x3FFF) + 1
    return None


def decodificar_imagem(corpo: bytes, max_pixels: int, aceitar_png_webp: bool = False) -> np.ndarray:
    """Decodifica depois de conferir o tamanho declarado no cabecalho.

    Reconhecimento aceita so JPEG (o que o navegador do terminal envia). O cadastro tambem aceita PNG e
    WEBP (fotos de celular/galeria): sao decodificados para pixels e so o recorte do rosto e guardado.
    Imagem acima de `max_pixels`: 413 `imagem_grande_demais`. Qualquer outra coisa: 422 `imagem_invalida`.
    """
    dimensoes = dimensoes_jpeg(corpo)
    if dimensoes is None and aceitar_png_webp:
        dimensoes = dimensoes_png(corpo) or dimensoes_webp(corpo)
    if dimensoes is None or dimensoes[0] <= 0 or dimensoes[1] <= 0:
        raise ErroApi(422, "imagem_invalida", "Envie a foto em JPEG" + (", PNG ou WEBP." if aceitar_png_webp else "."))
    if dimensoes[0] * dimensoes[1] > max_pixels:
        raise ErroApi(413, "imagem_grande_demais", "A imagem tem resolucao alta demais. Reduza a foto e envie de novo.")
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
        corpo = {"erro": erro.erro}
        if erro.mensagem:
            corpo["mensagem"] = erro.mensagem
        return JSONResponse(corpo, status_code=erro.status, headers=erro.headers)

    # ---------------------------------------------------------- dependencias

    def exigir_terminal(authorization: str | None = Header(default=None)) -> tokens.Credencial:
        esquema, _, token = (authorization or "").partition(" ")
        if esquema.lower() != "bearer" or not token:
            raise ErroApi(401, "nao_autorizado")
        credencial = tokens.validar_token(segredo_terminal, token.strip(), agora_unix())
        if credencial is None:
            raise ErroApi(401, "nao_autorizado")
        return credencial

    def exigir_segredo_site(x_facial_secret: str | None = Header(default=None)) -> None:
        if not _iguais(x_facial_secret, segredo_site):
            raise ErroApi(401, "nao_autorizado")

    def academia_do_site(x_academia_id: str | None = Header(default=None)) -> str:
        """Academia da chamada do portal (so quem tem o segredo do site chega aqui): 32 hex, sem hifens."""
        academia = (x_academia_id or "").strip().lower().replace("-", "")
        if not tokens.academia_valida(academia):
            raise ErroApi(422, "academia_id_invalida")
        return academia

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
    def reconhecer(credencial: tokens.Credencial = Depends(exigir_terminal), corpo: bytes = Depends(corpo_limitado)):
        frame = decodificar_imagem(corpo, config.MAX_PIXELS_RECONHECER)
        try:
            return servico.processar(credencial.terminal_id, frame, time.monotonic(), credencial.academia_id)
        except ServicoOcupado:
            raise _ocupado() from None

    @app.put("/v1/contexto")
    def contexto(credencial: tokens.Credencial = Depends(exigir_terminal), corpo: bytes = Depends(corpo_limitado)):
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
        return {"alunos": servico.definir_contexto(credencial.terminal_id, ids, time.monotonic(), credencial.academia_id)}

    # ------------------------------------------------ pessoas nao identificadas
    # Fotos de quem passou sem ser reconhecido, guardadas por poucas horas para a equipe conferir (ver desconhecidos.py).
    # Mesma credencial do terminal: so a equipe logada no portal recebe o token.

    def id_desconhecido(id_: str) -> str:
        if not _ID_DESCONHECIDO.fullmatch(id_):
            raise ErroApi(422, "id_invalido")
        return id_

    @app.get("/v1/nao-identificados")
    def nao_identificados(credencial: tokens.Credencial = Depends(exigir_terminal)):
        return {"itens": servico.listar_desconhecidos(credencial.academia_id), "retencao_horas": config.RETENCAO_NAO_IDENTIFICADOS_HORAS}

    @app.get("/v1/nao-identificados/{id_}/foto")
    def foto_nao_identificado(
        id_: str = Depends(id_desconhecido), credencial: tokens.Credencial = Depends(exigir_terminal)
    ):
        caminho = servico.foto_desconhecido(id_, credencial.academia_id)
        if caminho is None:
            raise ErroApi(404, "nao_encontrado")
        return FileResponse(caminho, media_type="image/jpeg", headers={"Cache-Control": "private, no-store"})

    @app.delete("/v1/nao-identificados/{id_}")
    def excluir_nao_identificado(
        id_: str = Depends(id_desconhecido), credencial: tokens.Credencial = Depends(exigir_terminal)
    ):
        return {"removido": servico.excluir_desconhecido(id_, credencial.academia_id)}

    @app.post("/v1/alunos/{aluno_id}/rostos")
    def cadastrar_rosto(
        _: None = Depends(exigir_segredo_site),
        academia_id: str = Depends(academia_do_site),
        aluno_id: str = Depends(aluno_valido),
        corpo: bytes = Depends(corpo_limitado),
    ):
        frame = decodificar_imagem(corpo, config.MAX_PIXELS_CADASTRO, aceitar_png_webp=True)
        try:
            return servico.cadastrar_rosto(aluno_id, frame, config.agora(), academia_id)
        except ErroCadastro as erro:
            raise ErroApi(erro.status, erro.codigo, erro.mensagem) from None
        except ServicoOcupado:
            raise _ocupado() from None

    @app.delete("/v1/alunos/{aluno_id}/biometria")
    def excluir_biometria(
        _: None = Depends(exigir_segredo_site),
        academia_id: str = Depends(academia_do_site),
        aluno_id: str = Depends(aluno_valido),
    ):
        return {"removidos": servico.excluir(aluno_id, academia_id)}

    @app.get("/v1/saude")
    def saude():
        return {"modelo": servico.nome_modelo, **servico.estatisticas()}

    return app
