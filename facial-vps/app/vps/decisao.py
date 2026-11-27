"""Decisao de quem e a pessoa, com preferencia pela turma da hora.

`reconhecimento.escolher_aluno` decide entre TODOS os alunos. Aqui, quando o portal
informa quem esta matriculado na turma que acontece agora, os alunos dessa turma
ganham um pequeno bonus de similaridade. Efeito:

- entre duas criancas parecidas, a que esta na turma da hora vence o desempate;
- o limiar continua valendo sobre a similaridade REAL (o bonus nao aprova ninguem);
- quem nao esta na turma (aluno de outro horario, visitante) continua reconhecido,
  so sem o bonus.

Nao e um filtro: restringir a lista a turma faria uma crianca de outra turma, parecida
com uma da turma, ser chamada pelo nome errado.
"""

from __future__ import annotations

from dataclasses import dataclass
from typing import Collection, Sequence

import numpy as np

from app import config
from app.reconhecimento import similaridade


@dataclass(frozen=True)
class Decisao:
    """Resultado detalhado de uma comparacao (o detalhe alimenta o log de calibracao)."""

    aluno_id: str | None  #: quem foi aceito, ou None
    score: float  #: mesmo valor que `escolher_com_preferencia` devolve
    candidato: str | None = None  #: o aluno mais parecido, aceito ou nao
    segundo: float | None = None  #: similaridade real do melhor colocado de OUTRO aluno
    motivo: str = "aceito"  #: aceito | abaixo_limiar | margem | catalogo_vazio


def decidir(
    vetor: np.ndarray,
    catalogo: Sequence[tuple[str, np.ndarray]],
    preferidos: Collection[str] = (),
    bonus: float | None = None,
    limiar: float | None = None,
    margem: float | None = None,
) -> Decisao:
    limiar = config.LIMIAR_SIMILARIDADE if limiar is None else limiar
    margem = config.MARGEM_MINIMA if margem is None else margem
    bonus = config.BONUS_TURMA if bonus is None else bonus

    if not catalogo:
        return Decisao(None, 0.0, motivo="catalogo_vazio")

    melhor_por_aluno: dict[str, float] = {}
    for aluno_id, referencia in catalogo:
        score = similaridade(vetor, referencia)
        if score > melhor_por_aluno.get(aluno_id, -1.0):
            melhor_por_aluno[aluno_id] = score

    def ajustado(par: tuple[str, float]) -> float:
        aluno_id, score = par
        return score + (bonus if aluno_id in preferidos else 0.0)

    ranking = sorted(melhor_por_aluno.items(), key=ajustado, reverse=True)
    aluno_id, real = ranking[0]
    segundo = ranking[1][1] if len(ranking) > 1 else None

    if real < limiar:
        return Decisao(None, max(melhor_por_aluno.values()), aluno_id, segundo, "abaixo_limiar")
    if len(ranking) > 1 and (ajustado(ranking[0]) - ajustado(ranking[1])) < margem:
        return Decisao(None, real, aluno_id, segundo, "margem")
    return Decisao(aluno_id, real, aluno_id, segundo, "aceito")


def escolher_com_preferencia(
    vetor: np.ndarray,
    catalogo: Sequence[tuple[str, np.ndarray]],
    preferidos: Collection[str] = (),
    bonus: float | None = None,
    limiar: float | None = None,
    margem: float | None = None,
) -> tuple[str | None, float]:
    """`(aluno_id, similaridade_real)` ou `(None, melhor_similaridade)` se nao ha certeza."""
    d = decidir(vetor, catalogo, preferidos, bonus, limiar, margem)
    return d.aluno_id, d.score
