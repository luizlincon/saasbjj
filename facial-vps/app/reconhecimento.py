"""Deteccao de rostos e a decisao de quem e a pessoa.

A parte que importa aqui nao e o modelo: e `escolher_aluno`, que decide quando
NAO decidir. Um totem que chama o aluno pelo nome errado na frente da turma
perde a confianca da academia inteira e nao volta mais.

O modelo fica atras da interface `Reconhecedor` e cada vetor guardado carrega o
nome do modelo que o gerou, entao trocar de modelo e um reprocessamento em lote
dos recortes salvos, nunca um recadastro dos alunos.
"""

from __future__ import annotations

from dataclasses import dataclass
from typing import Protocol, Sequence

import numpy as np

from app import config


@dataclass(eq=False)
class RostoDetectado:
    """Um rosto encontrado num frame, ja alinhado e vetorizado."""

    bbox: tuple[int, int, int, int]
    largura: int
    vetor: np.ndarray
    recorte: np.ndarray | None
    #: confianca do detector e 5 pontos do rosto (olhos, nariz, boca); usados na qualidade do cadastro
    det_score: float | None = None
    kps: np.ndarray | None = None


class Reconhecedor(Protocol):
    nome_modelo: str

    def detectar(self, frame: np.ndarray) -> list[RostoDetectado]: ...


# --------------------------------------------------------------------------
# Logica pura de decisao
# --------------------------------------------------------------------------


def similaridade(a: np.ndarray, b: np.ndarray) -> float:
    """Similaridade de cosseno. Os vetores ja chegam normalizados."""
    return float(np.dot(a, b))


def maior_rosto(rostos: Sequence[RostoDetectado]) -> RostoDetectado | None:
    """Quem esta mais perto da camera e quem esta fazendo check-in."""
    if not rostos:
        return None
    return max(rostos, key=lambda r: r.largura)


def escolher_aluno(
    vetor: np.ndarray,
    catalogo: Sequence[tuple[int, np.ndarray]],
    limiar: float | None = None,
    margem: float | None = None,
) -> tuple[int | None, float]:
    """Decide de quem e o rosto, ou se recusa a decidir.

    `catalogo` e uma lista de `(aluno_id, vetor)` com varias fotos por aluno.
    Devolve `(aluno_id, score)` ou `(None, melhor_score)`.

    Duas travas, nesta ordem:

    1. o melhor score precisa passar do `limiar`;
    2. o melhor precisa estar `margem` a frente do melhor de OUTRO aluno.

    A segunda existe para irmaos, primos e pessoas parecidas: no empate, o
    sistema devolve None e a pessoa passa de novo ou o recepcionista lanca na
    mao. Errar a pessoa e pior do que nao reconhecer.
    """
    limiar = config.LIMIAR_SIMILARIDADE if limiar is None else limiar
    margem = config.MARGEM_MINIMA if margem is None else margem

    if not catalogo:
        return None, 0.0

    # Melhor score de cada aluno: varias fotos do mesmo aluno sao aliadas,
    # nao concorrentes.
    melhor_por_aluno: dict[int, float] = {}
    for aluno_id, referencia in catalogo:
        score = similaridade(vetor, referencia)
        if score > melhor_por_aluno.get(aluno_id, -1.0):
            melhor_por_aluno[aluno_id] = score

    ranking = sorted(melhor_por_aluno.items(), key=lambda par: par[1], reverse=True)
    aluno_id, melhor = ranking[0]

    if melhor < limiar:
        return None, melhor

    if len(ranking) > 1 and (melhor - ranking[1][1]) < margem:
        return None, melhor

    return aluno_id, melhor


# --------------------------------------------------------------------------
# Implementacao ArcFace (InsightFace / buffalo_l)
# --------------------------------------------------------------------------


class ArcFaceReconhecedor:
    """Detector SCRFD + reconhecedor ArcFace, rodando em CPU.

    Carrega apenas os modulos `detection` e `recognition`. O pacote buffalo_l
    tambem traz estimativa de idade/genero e landmarks 3D, que nao usamos: sao
    memoria e tempo de carga jogados fora.
    """

    def __init__(self, nome_modelo: str | None = None, det_size: tuple[int, int] | None = None):
        self.nome_modelo = nome_modelo or config.MODELO
        self._det_size = det_size or config.DET_SIZE
        self._app = None

    def carregar(self):
        """Carga preguicosa: importar insightface custa segundos."""
        if self._app is None:
            from insightface.app import FaceAnalysis

            app = FaceAnalysis(
                name=self.nome_modelo,
                allowed_modules=["detection", "recognition"],
                providers=["CPUExecutionProvider"],
            )
            app.prepare(ctx_id=-1, det_size=self._det_size)
            self._app = app
        return self._app

    def detectar(self, frame: np.ndarray) -> list[RostoDetectado]:
        from insightface.utils import face_align

        app = self.carregar()
        rostos: list[RostoDetectado] = []
        for face in app.get(frame):
            x1, y1, x2, y2 = (int(valor) for valor in face.bbox)
            rostos.append(
                RostoDetectado(
                    bbox=(x1, y1, x2, y2),
                    largura=max(0, x2 - x1),
                    vetor=np.asarray(face.normed_embedding, dtype=np.float32),
                    # norm_crop alinha pelos 5 pontos do rosto: e o recorte
                    # que permite reprocessar tudo se o modelo mudar.
                    recorte=face_align.norm_crop(frame, face.kps),
                    det_score=float(face.det_score),
                    kps=np.asarray(face.kps, dtype=np.float32),
                )
            )
        return rostos
