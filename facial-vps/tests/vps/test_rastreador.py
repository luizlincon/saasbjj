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


# ------------------------------------------------- votos com hora, janela e troca de vencedor


def nova_trilha():
    return Trilha(id=1, bbox=caixa(0), criada_em=0, visto_em=0)


def test_ttl_e_distancia_padrao_vem_da_config():
    from app import config

    r = Rastreador()
    assert r.ttl_segundos == config.TTL_TRILHA_SEGUNDOS <= 1.0
    assert r.distancia_maxima == config.DISTANCIA_MAXIMA_TRILHA == 0.5


def test_distancia_maxima_de_meia_largura():
    r = Rastreador()
    a = r.atualizar([caixa(100)], 0.0)[0]
    assert r.atualizar([caixa(145)], 0.2)[0] is a  # 0.45 largura
    outra = r.atualizar([caixa(215)], 0.4)[0]  # 0.7 largura
    assert outra is not a


def test_larguras_muito_diferentes_nao_sao_a_mesma_pessoa():
    r = Rastreador()
    a = r.atualizar([(100, 100, 200, 200)], 0.0)[0]
    b = r.atualizar([(110, 110, 150, 150)], 0.2)[0]  # mesmo centro aproximado, 40% da largura
    assert b is not a


def test_melhor_casamento_global_e_nao_ordem_de_chegada():
    r = Rastreador()
    a, b = r.atualizar([caixa(100), caixa(150)], 0.0)
    # a deteccao 0 esta perto das duas trilhas; a 1 encaixa perfeitamente na A: a A fica com a 1
    n0, n1 = r.atualizar([caixa(125), caixa(100)], 0.2)
    assert n1 is a and n0 is b


def test_trilhas_expiradas_ficam_disponiveis_para_log():
    r = Rastreador(ttl_segundos=1.0)
    antiga = r.atualizar([caixa(100)], 0.0)[0]
    r.atualizar([caixa(700)], 5.0)
    assert r.expiradas == [antiga]
    r.atualizar([caixa(700)], 5.2)
    assert r.expiradas == []


def test_votos_expiram_pela_janela_movel():
    t = nova_trilha()
    t.registrar_voto("a", 0.7, 0.0)
    t.registrar_voto("a", 0.7, 2.0)
    t.registrar_voto("a", 0.7, 3.5)
    t.expirar(3.5, janela=3.0)  # corte 0.5: o voto de 0.0 cai
    assert t.votos["a"] == [0.7, 0.7] and t.votos_t["a"] == [2.0, 3.5]
    t.expirar(10.0, janela=3.0)
    assert t.votos == {} and t.vencedor() is None and t.lider is None


def test_votos_sem_hora_nao_expiram():
    t = nova_trilha()
    t.votos = {"a": [0.6, 0.7]}
    t.expirar(100.0, janela=3.0)
    assert t.votos == {"a": [0.6, 0.7]}


def test_desconhecidos_tambem_tem_janela():
    t = nova_trilha()
    for instante in (0.0, 1.0, 5.0):
        t.registrar_desconhecido(instante)
    t.expirar(5.0, janela=3.0)
    assert t.desconhecidos == 3  # total desde o inicio (espacamento)
    assert t.desconhecidos_t == [5.0]  # so o que cabe na janela conta na concordancia


def test_trocar_de_vencedor_descarta_os_votos_do_anterior():
    t = nova_trilha()
    t.registrar_voto("a", 0.6, 0.0)
    t.registrar_voto("a", 0.6, 0.1)
    t.registrar_voto("b", 0.9, 0.2)  # ainda a na frente: nada some
    assert set(t.votos) == {"a", "b"} and t.lider == "a"
    t.registrar_voto("b", 0.9, 0.3)
    t.registrar_voto("b", 0.9, 0.4)  # b passa a frente
    assert set(t.votos) == {"b"} and t.lider == "b"
    assert "a" not in t.vetores_soma


def test_resetar_zera_tudo_menos_a_posicao():
    import numpy as np

    t = nova_trilha()
    t.registrar_voto("a", 0.6, 0.0, np.array([1.0, 0.0], dtype=np.float32))
    t.registrar_desconhecido(0.1)
    t.confirmado = "a"
    t.quadros = 7
    t.resetar()
    assert t.confirmado is None and t.votos == {} and t.desconhecidos == 0 and t.desconhecidos_t == []
    assert t.quadros == 7 and t.bbox == caixa(0)


def test_vetor_do_vencedor_e_a_media_normalizada():
    import numpy as np

    t = nova_trilha()
    t.registrar_voto("a", 0.6, 0.0, np.array([1.0, 0.0], dtype=np.float32))
    t.registrar_voto("a", 0.6, 0.1, np.array([0.0, 1.0], dtype=np.float32))
    ref = t.vetor_do_vencedor("a")
    assert np.linalg.norm(ref) == __import__("pytest").approx(1.0)
    assert t.vetor_do_vencedor("zzz") is None
