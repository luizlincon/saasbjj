"""Qualidade da foto de CADASTRO: logica pura, sem modelo.

Cada checagem devolve um codigo de recusa (ou None se passou). Os codigos viram o
`erro` do 422 e, para os novos, ganham uma `mensagem` em portugues para a tela.
Os limites vem de `config` (variaveis de ambiente) e sao lidos na hora da chamada.
"""

from __future__ import annotations

import math

import cv2
import numpy as np

from app import config
from app.reconhecimento import RostoDetectado

MENSAGENS = {
    "nenhum_rosto": "Nao encontramos um rosto na foto. Tire outra, de frente e com o rosto inteiro.",
    "varios_rostos": "Ha mais de um rosto na foto. Envie uma foto so do aluno.",
    "imagem_invalida": "Nao foi possivel ler a foto. Tire outra.",
    "deteccao_fraca": "O rosto nao ficou bem definido na foto. Tire outra, com o rosto inteiro e bem iluminado.",
    "imagem_borrada": "A foto esta borrada. Segure o aparelho firme, foque no rosto e tire outra.",
    "rosto_de_lado": "O rosto esta virado. Peca para olhar de frente para a camera e tire outra foto.",
    "imagem_escura": "A foto esta escura demais. Procure um lugar mais iluminado e tire outra.",
    "imagem_estourada": "A foto esta clara demais (luz estourada). Evite luz direta no rosto e tire outra.",
    "rosto_pequeno": "O rosto esta pequeno ou longe. Aproxime a camera e tire outra foto.",
    "rosto_parecido_com_outro_aluno": "Este rosto e parecido com o de outro aluno ja cadastrado. Confira se a foto e do aluno certo.",
}


def largura_minima_cadastro() -> int:
    """LARGURA_MIN_ROSTO e o piso; LARGURA_MIN_CADASTRO so pode endurecer."""
    return max(config.LARGURA_MIN_ROSTO, config.LARGURA_MIN_CADASTRO)


def _cinza(recorte: np.ndarray) -> np.ndarray:
    if recorte.ndim == 3:
        return cv2.cvtColor(recorte, cv2.COLOR_BGR2GRAY)
    return recorte


def nitidez(recorte: np.ndarray) -> float:
    """Variancia do Laplaciano: quanto menor, mais borrado."""
    return float(cv2.Laplacian(_cinza(recorte), cv2.CV_64F).var())


def brilho(recorte: np.ndarray) -> float:
    return float(_cinza(recorte).mean())


def yaw_graus(kps: np.ndarray | None) -> float | None:
    """Giro lateral APROXIMADO (graus) pelos 5 pontos: olho esq., olho dir., nariz, boca esq., boca dir.

    A ponta do nariz fica ~meio espaco interocular a frente da linha dos olhos, entao o deslocamento
    horizontal do nariz em relacao ao meio dos olhos, dividido pela distancia entre os olhos,
    vale ~0.5*sin(yaw). Estimativa grosseira (nao e uma pose 3D); serve para barrar rosto de perfil.
    """
    if kps is None:
        return None
    k = np.asarray(kps, dtype=np.float64)
    if k.shape != (5, 2):
        return None
    olho_e, olho_d, nariz = k[0], k[1], k[2]
    dist = float(np.linalg.norm(olho_d - olho_e))
    if dist < 1e-6:
        return None
    meio_x = (olho_e[0] + olho_d[0]) / 2.0
    razao = (float(nariz[0]) - meio_x) / dist
    seno = max(-1.0, min(1.0, razao / 0.5))
    return math.degrees(math.asin(seno))


def medir(rosto: RostoDetectado) -> dict:
    """Metricas da foto (vao para o log de calibracao do cadastro)."""
    medidas: dict = {"largura": rosto.largura, "det_score": rosto.det_score, "yaw": None, "nitidez": None, "brilho": None}
    yaw = yaw_graus(rosto.kps)
    if yaw is not None:
        medidas["yaw"] = round(yaw, 1)
    if rosto.recorte is not None:
        medidas["nitidez"] = round(nitidez(rosto.recorte), 1)
        medidas["brilho"] = round(brilho(rosto.recorte), 1)
    return medidas


def avaliar(rosto: RostoDetectado) -> str | None:
    """Codigo da primeira recusa por qualidade, ou None se a foto serve. Metricas ausentes nao recusam."""
    if rosto.largura < largura_minima_cadastro():
        return "rosto_pequeno"
    if rosto.det_score is not None and rosto.det_score < config.DET_SCORE_MIN_CADASTRO:
        return "deteccao_fraca"
    yaw = yaw_graus(rosto.kps)
    if yaw is not None and abs(yaw) > config.YAW_MAX_CADASTRO:
        return "rosto_de_lado"
    if rosto.recorte is not None:
        if nitidez(rosto.recorte) < config.NITIDEZ_MIN_CADASTRO:
            return "imagem_borrada"
        b = brilho(rosto.recorte)
        if b < config.BRILHO_MIN_CADASTRO:
            return "imagem_escura"
        if b > config.BRILHO_MAX_CADASTRO:
            return "imagem_estourada"
    return None
