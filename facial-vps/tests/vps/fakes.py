"""Dubles de teste: nada aqui carrega modelo, abre camera ou usa rede."""

import numpy as np

from app import reconhecimento


class ReconhecedorFalso:
    """Dubla o ArcFace: os testes nao carregam modelo nem abrem camera."""

    nome_modelo = "falso"

    def __init__(self):
        self.proximos: list[reconhecimento.RostoDetectado] = []

    def detectar(self, frame):
        return self.proximos


def rosto(vetor, largura=200):
    return reconhecimento.RostoDetectado(
        bbox=(0, 0, largura, largura),
        largura=largura,
        vetor=vetor,
        recorte=np.zeros((112, 112, 3), np.uint8),
    )


def v(*componentes):
    a = np.array(componentes, dtype=np.float32)
    return a / np.linalg.norm(a)


def frame():
    return np.zeros((480, 640, 3), np.uint8)
