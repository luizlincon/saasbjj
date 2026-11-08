"""Dubles de teste: nada aqui carrega modelo, abre camera ou usa rede."""

import numpy as np

from app import reconhecimento
from app.vps.rastreador import Caixa


class ReconhecedorFalso:
    """Dubla o ArcFace: os testes nao carregam modelo nem abrem camera."""

    nome_modelo = "falso"

    def __init__(self):
        self.proximos: list[reconhecimento.RostoDetectado] = []
        self.vetorizados = 0

    def detectar(self, frame):
        return self.proximos

    # Deteccao em duas etapas (usada no reconhecimento de varias pessoas): a "caixa" carrega o rosto falso.
    def detectar_caixas(self, frame):
        return [Caixa(bbox=r.bbox, largura=r.largura, qualidade=1.0, bruto=r) for r in self.proximos]

    def vetorizar(self, frame, caixa):
        self.vetorizados += 1
        return caixa.bruto.vetor


def rosto(vetor, largura=200, x=0):
    return reconhecimento.RostoDetectado(
        bbox=(x, 0, x + largura, largura),
        largura=largura,
        vetor=vetor,
        recorte=np.zeros((112, 112, 3), np.uint8),
    )


def v(*componentes):
    a = np.array(componentes, dtype=np.float32)
    return a / np.linalg.norm(a)


def frame():
    return np.zeros((480, 640, 3), np.uint8)
