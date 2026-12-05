"""Rastreamento de varios rostos entre quadros.

A camera fica fixa num corredor e varias criancas passam juntas. Cada rosto
detectado vira uma TRILHA: o rastreador liga o rosto de um quadro ao do quadro
anterior (pela sobreposicao, pelo centro e pelo tamanho da caixa) e a trilha acumula
os votos de quem ela parece ser. Assim cada pessoa e confirmada sozinha, com poucos
quadros, e quem ja foi confirmado deixa de ser recalculado (a parte cara do
reconhecimento e vetorizar o rosto; o servico so o revisita de tempos em tempos).

Votos tem hora: valem so numa janela movel (`expirar`), e quadros desconhecidos da
trilha tambem contam na concordancia. Se o vencedor muda, os votos do anterior caem.

Logica pura: sem modelo, sem camera, sem relogio proprio (o chamador passa `agora`).
"""

from __future__ import annotations

from dataclasses import dataclass, field
from typing import Sequence

import numpy as np

from app import config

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
    #: aluno_id -> similaridades dos quadros em que ele venceu (ordem cronologica)
    votos: dict[str, list[float]] = field(default_factory=dict)
    #: aluno_id -> instante de cada voto (paralelo a `votos`)
    votos_t: dict[str, list[float]] = field(default_factory=dict)
    #: aluno_id -> soma dos vetores dos votos (referencia da confirmacao)
    vetores_soma: dict[str, np.ndarray] = field(default_factory=dict)
    #: quem esta na frente (para detectar a troca de vencedor)
    lider: str | None = None
    #: total de quadros desconhecidos desde o inicio (espacamento e registro de desconhecidos)
    desconhecidos: int = 0
    #: instantes dos quadros desconhecidos (janela movel, para a concordancia)
    desconhecidos_t: list[float] = field(default_factory=list)
    melhor_desconhecido: float = 0.0
    quadros: int = 0
    #: aluno ja confirmado nesta trilha (nao e recalculado nem reenviado)
    confirmado: str | None = None
    #: vetor medio do rosto no momento da confirmacao e ultima vez que foi conferido
    vetor_confirmado: np.ndarray | None = None
    verificado_em: float = 0.0
    #: registro em `desconhecidos` criado para esta trilha (desfeito se a pessoa for reconhecida depois)
    desconhecido_id: str | None = None
    desconhecido_registrado: bool = False
    #: ultima comparacao (para o log de calibracao)
    ult_candidato: str | None = None
    ult_melhor: float = 0.0
    ult_segundo: float | None = None
    ult_largura: int = 0
    ult_det_score: float | None = None

    @property
    def total_votos(self) -> int:
        return sum(len(s) for s in self.votos.values())

    def vencedor(self) -> tuple[str, int, float] | None:
        """(aluno_id, votos, similaridade media) de quem tem mais votos, ou None."""
        if not self.votos:
            return None
        aluno, sims = max(self.votos.items(), key=lambda par: (len(par[1]), sum(par[1])))
        return aluno, len(sims), sum(sims) / len(sims)

    def registrar_voto(self, aluno_id: str, similaridade: float, agora: float, vetor: np.ndarray | None = None) -> None:
        """Soma um voto. Se o vencedor MUDOU, os votos dos outros alunos sao descartados."""
        self.votos.setdefault(aluno_id, []).append(similaridade)
        self.votos_t.setdefault(aluno_id, []).append(agora)
        if vetor is not None:
            acumulado = self.vetores_soma.get(aluno_id)
            self.vetores_soma[aluno_id] = vetor.astype(np.float32) if acumulado is None else acumulado + vetor
        atual = self.vencedor()
        if atual is None:
            return
        if self.lider is not None and atual[0] != self.lider:
            for outro in [a for a in self.votos if a != atual[0]]:
                self._remover_aluno(outro)
        self.lider = atual[0]

    def registrar_desconhecido(self, agora: float) -> None:
        self.desconhecidos += 1
        self.desconhecidos_t.append(agora)

    def _remover_aluno(self, aluno_id: str) -> None:
        self.votos.pop(aluno_id, None)
        self.votos_t.pop(aluno_id, None)
        self.vetores_soma.pop(aluno_id, None)

    def expirar(self, agora: float, janela: float) -> None:
        """Esquece votos e quadros desconhecidos mais antigos que a janela. Votos sem hora nao expiram."""
        corte = agora - janela
        for aluno in list(self.votos):
            tempos = self.votos_t.get(aluno, [])
            velhos = sum(1 for t in tempos if t < corte)
            if velhos and len(tempos) == len(self.votos[aluno]):
                del self.votos[aluno][:velhos]
                del tempos[:velhos]
                if not self.votos[aluno]:
                    self._remover_aluno(aluno)
        if self.lider is not None and self.lider not in self.votos:
            self.lider = None
        self.desconhecidos_t = [t for t in self.desconhecidos_t if t >= corte]

    def vetor_do_vencedor(self, aluno_id: str) -> np.ndarray | None:
        soma = self.vetores_soma.get(aluno_id)
        if soma is None:
            return None
        norma = float(np.linalg.norm(soma))
        return soma / norma if norma > 0 else None

    def limpar_votos(self) -> None:
        self.votos.clear()
        self.votos_t.clear()
        self.vetores_soma.clear()
        self.lider = None

    def resetar(self) -> None:
        """A trilha passou a ser outra pessoa: recomeca do zero (mantem posicao e contagem de quadros)."""
        self.limpar_votos()
        self.desconhecidos = 0
        self.desconhecidos_t.clear()
        self.melhor_desconhecido = 0.0
        self.confirmado = None
        self.vetor_confirmado = None
        self.desconhecido_id = None
        self.desconhecido_registrado = False


def _centro(b: Bbox) -> tuple[float, float]:
    return (b[0] + b[2]) / 2.0, (b[1] + b[3]) / 2.0


def _largura(b: Bbox) -> float:
    return max(1.0, float(b[2] - b[0]))


def iou(a: Bbox, b: Bbox) -> float:
    ix = max(0.0, min(a[2], b[2]) - max(a[0], b[0]))
    iy = max(0.0, min(a[3], b[3]) - max(a[1], b[1]))
    inter = ix * iy
    if inter <= 0:
        return 0.0
    area = lambda c: max(0.0, float(c[2] - c[0])) * max(0.0, float(c[3] - c[1]))  # noqa: E731
    uniao = area(a) + area(b) - inter
    return inter / uniao if uniao > 0 else 0.0


class Rastreador:
    """Liga detecoes a trilhas pelo MELHOR casamento global (maior IoU primeiro), nao pela ordem de chegada."""

    #: Menor razao entre as larguras de duas caixas para serem a mesma pessoa (perto x longe nao casam).
    RAZAO_LARGURA_MINIMA = 0.5

    def __init__(self, ttl_segundos: float | None = None, distancia_maxima: float | None = None):
        self.ttl_segundos = config.TTL_TRILHA_SEGUNDOS if ttl_segundos is None else ttl_segundos
        #: Quantas larguras de rosto o centro pode andar entre quadros e ainda ser a mesma pessoa.
        self.distancia_maxima = config.DISTANCIA_MAXIMA_TRILHA if distancia_maxima is None else distancia_maxima
        self._trilhas: list[Trilha] = []
        self._proximo_id = 1
        #: trilhas descartadas pelo TTL na ultima chamada de `atualizar`
        self.expiradas: list[Trilha] = []

    @property
    def trilhas(self) -> Sequence[Trilha]:
        return tuple(self._trilhas)

    def atualizar(self, bboxes: Sequence[Bbox], agora: float) -> list[Trilha]:
        """Devolve uma trilha para cada caixa, na mesma ordem. Cria as que nao casam com nenhuma."""
        vivas = [t for t in self._trilhas if agora - t.visto_em <= self.ttl_segundos]
        self.expiradas = [t for t in self._trilhas if t not in vivas]
        self._trilhas = vivas

        pares: list[tuple[float, float, int, int]] = []
        for i, caixa in enumerate(bboxes):
            cx, cy = _centro(caixa)
            wc = _largura(caixa)
            for j, trilha in enumerate(self._trilhas):
                tx, ty = _centro(trilha.bbox)
                wt = _largura(trilha.bbox)
                if min(wc, wt) / max(wc, wt) < self.RAZAO_LARGURA_MINIMA:
                    continue
                distancia = (((cx - tx) ** 2 + (cy - ty) ** 2) ** 0.5) / max(wc, wt)
                if distancia <= self.distancia_maxima:
                    pares.append((-iou(caixa, trilha.bbox), distancia, i, j))

        resultado: list[Trilha | None] = [None] * len(bboxes)
        usadas: set[int] = set()
        for _, _, i, j in sorted(pares):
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
