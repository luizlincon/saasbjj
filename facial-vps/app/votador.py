"""Voto temporal: a terceira trava contra falso positivo.

Um unico frame reconhecendo alguem nao vale nada. Um borrao de movimento, uma
sombra, um rosto de perfil por um instante — qualquer um desses gera um palpite
solto. Exigir que o mesmo aluno vença em N frames seguidos elimina praticamente
todos, porque um erro momentaneo nao se repete de forma consistente.

O cooldown resolve o problema oposto: a pessoa que fica conversando na frente da
camera depois de bater a presenca nao pode disparar a confirmacao em rajada.
"""

from __future__ import annotations


class Votador:
    def __init__(self, frames_necessarios: int, cooldown_segundos: float):
        self.frames_necessarios = frames_necessarios
        self.cooldown_segundos = cooldown_segundos
        self._candidato: int | None = None
        self._contagem = 0
        self._ultima_confirmacao: dict[int, float] = {}

    def em_cooldown(self, aluno_id: int, agora: float) -> bool:
        ultima = self._ultima_confirmacao.get(aluno_id)
        return ultima is not None and (agora - ultima) <= self.cooldown_segundos

    @property
    def progresso(self) -> tuple[int | None, int]:
        """Quem esta sendo visto e ha quantos frames. Serve para a barra do totem."""
        return self._candidato, self._contagem

    def votar(self, aluno_id: int | None, agora: float) -> int | None:
        """Alimenta um frame e devolve o aluno confirmado, se houver.

        Devolve o id **uma unica vez**, no frame em que a sequencia se completa.
        """
        if aluno_id is None:
            self._candidato = None
            self._contagem = 0
            return None

        if aluno_id != self._candidato:
            self._candidato = aluno_id
            self._contagem = 1
        else:
            self._contagem += 1

        if self._contagem < self.frames_necessarios:
            return None

        # Sequencia completa: zera a contagem de qualquer forma, para nao
        # disparar de novo no frame seguinte.
        self._contagem = 0

        if self.em_cooldown(aluno_id, agora):
            return None

        self._ultima_confirmacao[aluno_id] = agora
        return aluno_id
