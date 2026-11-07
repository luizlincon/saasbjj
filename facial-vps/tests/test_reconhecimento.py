import numpy as np
import pytest

from app import reconhecimento as rec


def v(*componentes):
    a = np.array(componentes, dtype=np.float32)
    return a / np.linalg.norm(a)


def test_similaridade_identica_e_um():
    assert rec.similaridade(v(1, 0, 0), v(1, 0, 0)) == pytest.approx(1.0)


def test_similaridade_ortogonal_e_zero():
    assert rec.similaridade(v(1, 0, 0), v(0, 1, 0)) == pytest.approx(0.0)


def test_escolhe_aluno_claramente_parecido():
    catalogo = [(1, v(1, 0, 0)), (2, v(0, 1, 0))]
    aluno, score = rec.escolher_aluno(v(1, 0.05, 0), catalogo, limiar=0.45, margem=0.08)
    assert aluno == 1
    assert score > 0.9


def test_recusa_quando_ninguem_passa_do_limiar():
    catalogo = [(1, v(1, 0, 0)), (2, v(0, 1, 0))]
    aluno, _ = rec.escolher_aluno(v(0, 0, 1), catalogo, limiar=0.45, margem=0.08)
    assert aluno is None


def test_recusa_quando_dois_alunos_empatam():
    """Dois alunos parecidos: e melhor nao registrar do que registrar errado."""
    catalogo = [(1, v(1, 0, 0)), (2, v(0.99, 0.02, 0))]
    aluno, _ = rec.escolher_aluno(v(1, 0.01, 0), catalogo, limiar=0.45, margem=0.08)
    assert aluno is None


def test_usa_a_melhor_foto_de_cada_aluno():
    catalogo = [(1, v(0, 1, 0)), (1, v(1, 0, 0)), (2, v(0, 0, 1))]
    aluno, score = rec.escolher_aluno(v(1, 0, 0), catalogo, limiar=0.45, margem=0.08)
    assert aluno == 1
    assert score == pytest.approx(1.0)


def test_varias_fotos_do_mesmo_aluno_nao_disparam_a_margem():
    """A margem compara alunos diferentes, nunca fotos do mesmo aluno."""
    catalogo = [(1, v(1, 0, 0)), (1, v(1, 0.01, 0)), (1, v(1, 0.02, 0))]
    aluno, _ = rec.escolher_aluno(v(1, 0, 0), catalogo, limiar=0.45, margem=0.08)
    assert aluno == 1


def test_catalogo_vazio_nao_identifica():
    aluno, score = rec.escolher_aluno(v(1, 0, 0), [], limiar=0.45, margem=0.08)
    assert aluno is None
    assert score == 0.0


def test_aluno_unico_no_catalogo_e_aceito_sem_segundo_colocado():
    aluno, _ = rec.escolher_aluno(v(1, 0, 0), [(7, v(1, 0, 0))], limiar=0.45, margem=0.08)
    assert aluno == 7


def test_maior_rosto_e_o_escolhido():
    pequeno = rec.RostoDetectado(bbox=(0, 0, 50, 50), largura=50, vetor=v(1, 0, 0), recorte=None)
    grande = rec.RostoDetectado(bbox=(0, 0, 300, 300), largura=300, vetor=v(0, 1, 0), recorte=None)
    assert rec.maior_rosto([pequeno, grande]) is grande
    assert rec.maior_rosto([]) is None
