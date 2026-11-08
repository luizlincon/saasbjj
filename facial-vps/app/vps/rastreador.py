"""Rastreamento de varios rostos entre quadros.

A camera fica fixa num corredor e varias criancas passam juntas. Cada rosto
detectado vira uma TRILHA: o rastreador liga o rosto de um quadro ao do quadro
anterior (pelo centro e pelo tamanho da caixa) e a trilha acumula os votos de
quem ela parece ser. Assim cada pessoa e confirmada sozinha, com poucos quadros,
e quem ja foi confirmado deixa de ser recalculado (a parte cara do reconhecimento
e vetorizar o rosto).

Logica pura: sem modelo, sem camera, sem relogio proprio (o chamador passa `agora`).
"""

from __future__ import annotations

from dataclasses import dataclass, field
from typing import Sequence

Bbox = tuple[int, int, int, int]


@dataclass(eq=False)
class Caixa:
    """Um rosto detectado, ainda sem vetor. `bruto` guarda o que o modelo precisa para vetorizar depois."""

    bbox: Bbox
    largura: int
    qualidade: float = 1.0
    bruto: object | None = None


@dataclass(eq=False)
class Trilha:
    id: int
    bbox: Bbox
    criada_em: float
    visto_em: float
    #: aluno_id -> similaridades dos quadros em que ele venceu
    votos: dict[str, list[float]] = field(default_factory=dict)
    desconhecidos: int = 0
    melhor_desconhecido: float = 0.0
    quadros: int = 0
    #: aluno ja confirmado nesta trilha (nao e recalculado nem reenviado)
    confirmado: str | None = None
    #: registro em `desconhecidos` criado para esta trilha (desfeito se a pessoa for reconhecida depois)
    desconhecido_id: str | None = None
    desconhecido_registrado: bool = False

    @property
    def total_votos(self) -> int:
        return sum(len(s) for s in self.votos.values())

    def vencedor(self) -> tuple[str, int, float] | None:
        """(aluno_id, votos, similaridade media) de quem tem mais votos, ou None."""
        if not self.votos:
            return None
        aluno, sims = max(self.votos.items(), key=lambda par: (len(par[1]), sum(par[1])))
        return aluno, len(sims), sum(sims) / len(sims)


def _centro(b: Bbox) -> tuple[float, float]:
    return (b[0] + b[2]) / 2.0, (b[1] + b[3]) / 2.0


def _largura(b: Bbox) -> float:
    return max(1.0, float(b[2] - b[0]))


class Rastreador:
    """Liga detecoes a trilhas. Guloso por distancia: simples e suficiente para poucas pessoas."""

    #: Quantas larguras de rosto o centro pode andar entre quadros e ainda ser a mesma pessoa.
    DISTANCIA_MAXIMA = 1.0

    def __init__(self, ttl_segundos: float = 1.5):
        self.ttl_segundos = ttl_segundos
        self._trilhas: list[Trilha] = []
        self._proximo_id = 1

    @property
    def trilhas(self) -> Sequence[Trilha]:
        return tuple(self._trilhas)

    def atualizar(self, bboxes: Sequence[Bbox], agora: float) -> list[Trilha]:
        """Devolve uma trilha para cada caixa, na mesma ordem. Cria as que nao casam com nenhuma."""
        self._trilhas = [t for t in self._trilhas if agora - t.visto_em <= self.ttl_segundos]

        pares: list[tuple[float, int, int]] = []
        for i, caixa in enumerate(bboxes):
            cx, cy = _centro(caixa)
            for j, trilha in enumerate(self._trilhas):
                tx, ty = _centro(trilha.bbox)
                escala = max(_largura(caixa), _largura(trilha.bbox))
                distancia = (((cx - tx) ** 2 + (cy - ty) ** 2) ** 0.5) / escala
                if distancia <= self.DISTANCIA_MAXIMA:
                    pares.append((distancia, i, j))

        resultado: list[Trilha | None] = [None] * len(bboxes)
        usadas: set[int] = set()
        for _, i, j in sorted(pares):
            if resultado[i] is not None or j in usadas:
                continue
            resultado[i] = self._trilhas[j]
            usadas.add(j)

        saida: list[Trilha] = []
        for i, caixa in enumerate(bboxes):
            trilha = resultado[i]
            if trilha is None:
                trilha = Trilha(id=self._proximo_id, bbox=caixa, criada_em=agora, visto_em=agora)
                self._proximo_id += 1
                self._trilhas.append(trilha)
            trilha.bbox = caixa
            trilha.visto_em = agora
            saida.append(trilha)
        return saida
