from app.votador import Votador


def test_nao_confirma_antes_de_completar_a_sequencia():
    vot = Votador(frames_necessarios=5, cooldown_segundos=8)
    for i in range(4):
        assert vot.votar(1, agora=i) is None


def test_confirma_exatamente_no_frame_n():
    vot = Votador(frames_necessarios=5, cooldown_segundos=8)
    resultados = [vot.votar(1, agora=i) for i in range(5)]
    assert resultados == [None, None, None, None, 1]


def test_confirma_uma_vez_so_e_entra_em_cooldown():
    """Ficar parado na frente da camera nao pode gerar uma enxurrada."""
    vot = Votador(frames_necessarios=3, cooldown_segundos=8)
    for i in range(3):
        vot.votar(1, agora=i)
    assert [vot.votar(1, agora=3 + i) for i in range(6)] == [None] * 6


def test_confirma_de_novo_depois_do_cooldown():
    vot = Votador(frames_necessarios=2, cooldown_segundos=8)
    vot.votar(1, agora=0)
    assert vot.votar(1, agora=1) == 1
    assert vot.votar(1, agora=20) is None
    assert vot.votar(1, agora=21) == 1


def test_sequencia_interrompida_reinicia():
    vot = Votador(frames_necessarios=3, cooldown_segundos=8)
    vot.votar(1, agora=0)
    vot.votar(1, agora=1)
    vot.votar(None, agora=2)
    assert vot.votar(1, agora=3) is None
    assert vot.votar(1, agora=4) is None
    assert vot.votar(1, agora=5) == 1


def test_troca_de_pessoa_reinicia_a_contagem():
    vot = Votador(frames_necessarios=3, cooldown_segundos=8)
    vot.votar(1, agora=0)
    vot.votar(1, agora=1)
    assert vot.votar(2, agora=2) is None
    assert vot.votar(2, agora=3) is None
    assert vot.votar(2, agora=4) == 2


def test_cooldown_e_por_aluno():
    """Um aluno em cooldown nao pode travar o check-in do proximo da fila."""
    vot = Votador(frames_necessarios=2, cooldown_segundos=8)
    vot.votar(1, agora=0)
    assert vot.votar(1, agora=1) == 1
    vot.votar(2, agora=2)
    assert vot.votar(2, agora=3) == 2


def test_em_cooldown_informa_quem_esta_sendo_visto():
    vot = Votador(frames_necessarios=2, cooldown_segundos=8)
    vot.votar(1, agora=0)
    vot.votar(1, agora=1)
    assert vot.em_cooldown(1, agora=3) is True
    assert vot.em_cooldown(1, agora=30) is False
    assert vot.em_cooldown(2, agora=3) is False
