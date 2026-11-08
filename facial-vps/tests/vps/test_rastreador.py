from app.vps.rastreador import Rastreador, Trilha


def caixa(x, y=100, w=100):
    return (x, y, x + w, y + w)


def test_mesmo_rosto_em_quadros_seguidos_mantem_a_trilha():
    r = Rastreador()
    a = r.atualizar([caixa(100)], 0.0)[0]
    b = r.atualizar([caixa(130)], 0.3)[0]  # andou 30 px
    assert b is a
    assert len(r.trilhas) == 1


def test_dois_rostos_ficam_em_trilhas_separadas_e_cada_um_segue_o_seu():
    r = Rastreador()
    t1, t2 = r.atualizar([caixa(100), caixa(500)], 0.0)
    assert t1 is not t2
    # no quadro seguinte a ordem da deteccao troca: cada caixa ainda acha a sua trilha
    a, b = r.atualizar([caixa(510), caixa(110)], 0.3)
    assert a is t2 and b is t1


def test_rosto_novo_cria_trilha_nova():
    r = Rastreador()
    r.atualizar([caixa(100)], 0.0)
    antigo, novo = r.atualizar([caixa(110), caixa(700)], 0.3)
    assert antigo.id == 1 and novo.id == 2


def test_trilha_some_depois_do_ttl_e_volta_como_nova():
    r = Rastreador(ttl_segundos=1.0)
    primeira = r.atualizar([caixa(100)], 0.0)[0]
    primeira.confirmado = "aluno"
    depois = r.atualizar([caixa(100)], 5.0)[0]
    assert depois is not primeira
    assert depois.confirmado is None  # pessoa que saiu e voltou e reconhecida de novo


def test_dentro_do_ttl_a_trilha_sobrevive_a_um_quadro_sem_rosto():
    r = Rastreador(ttl_segundos=1.5)
    a = r.atualizar([caixa(100)], 0.0)[0]
    r.atualizar([], 0.5)  # crianca virou de costas por um quadro
    b = r.atualizar([caixa(120)], 1.0)[0]
    assert b is a


def test_salto_grande_demais_nao_e_a_mesma_pessoa():
    r = Rastreador()
    a = r.atualizar([caixa(100)], 0.0)[0]
    b = r.atualizar([caixa(900)], 0.2)[0]
    assert a is not b


def test_nao_ha_trilha_duplicada_para_o_mesmo_rosto():
    r = Rastreador()
    r.atualizar([caixa(100), caixa(400), caixa(700)], 0.0)
    r.atualizar([caixa(105), caixa(405), caixa(705)], 0.3)
    assert len(r.trilhas) == 3


def test_vencedor_usa_mais_votos_e_media():
    t = Trilha(id=1, bbox=caixa(0), criada_em=0, visto_em=0)
    assert t.vencedor() is None
    t.votos = {"a": [0.6, 0.7], "b": [0.9]}
    aluno, votos, media = t.vencedor()
    assert aluno == "a" and votos == 2 and abs(media - 0.65) < 1e-9
    assert t.total_votos == 3
