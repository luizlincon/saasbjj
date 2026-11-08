import numpy as np

from app.vps.decisao import escolher_com_preferencia


def vet(x, y):
    a = np.array([x, y], dtype=np.float32)
    return a / np.linalg.norm(a)


FACE = np.array([1.0, 0.0], dtype=np.float32)
A = ("a", np.array([0.80, 0.60], dtype=np.float32))  # similaridade 0.80
B = ("b", np.array([0.75, 0.6614378], dtype=np.float32))  # similaridade 0.75


def test_catalogo_vazio_nao_decide():
    assert escolher_com_preferencia(FACE, []) == (None, 0.0)


def test_sem_preferencia_margem_pequena_recusa():
    aluno, score = escolher_com_preferencia(FACE, [A, B])
    assert aluno is None and abs(score - 0.80) < 1e-4


def test_aluno_da_turma_que_lidera_desempata():
    aluno, score = escolher_com_preferencia(FACE, [A, B], preferidos={"a"})
    assert aluno == "a" and abs(score - 0.80) < 1e-4  # devolve a similaridade REAL, sem o bonus


def test_aluno_da_turma_em_segundo_nao_ultrapassa_o_lider():
    aluno, _ = escolher_com_preferencia(FACE, [A, B], preferidos={"b"})
    assert aluno is None  # com o bonus a diferenca fica pequena demais: recusa em vez de arriscar


def test_bonus_nao_aprova_quem_esta_abaixo_do_limiar():
    fraco = ("c", np.array([0.40, 0.9165151], dtype=np.float32))  # similaridade 0.40
    aluno, score = escolher_com_preferencia(FACE, [fraco], preferidos={"c"}, limiar=0.45)
    assert aluno is None and abs(score - 0.40) < 1e-4


def test_varias_fotos_do_mesmo_aluno_nao_concorrem_entre_si():
    a2 = ("a", np.array([0.78, 0.6258], dtype=np.float32))
    aluno, _ = escolher_com_preferencia(FACE, [A, a2])
    assert aluno == "a"


def test_quem_nao_esta_na_turma_continua_reconhecido_sem_bonus():
    longe = ("z", np.array([0.20, 0.9798], dtype=np.float32))  # similaridade 0.20
    aluno, _ = escolher_com_preferencia(FACE, [A, longe], preferidos={"z"})
    assert aluno == "a"
