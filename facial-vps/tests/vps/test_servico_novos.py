"""Comportamentos novos do servico: qualidade, duplicidade, janela de votos, troca de pessoa, fila e log."""

import json
import logging
import threading
import time

import numpy as np
import pytest

from app import config, sync
from app.vps import banco
from app.vps.tokens import ACADEMIA_PADRAO
from app.vps.servico import ErroCadastro, ServicoOcupado
from tests.vps.fakes import ReconhecedorFalso, frame, rosto, v
from tests.vps.test_servico import (  # noqa: F401 - `cenario` e fixture
    ANA,
    BIA,
    LUIS,
    MEIO,
    QUANDO,
    T1,
    Portal,
    adicionar,
    cenario,
    confirmacoes,
    quadros,
)

# ------------------------------------------------------ qualidade no cadastro


def test_cadastro_recusa_por_qualidade_e_nao_grava(cenario):
    s, rec, _, conn = cenario
    antes = banco.contar_rostos(conn)
    liso = np.full((112, 112, 3), 128, np.uint8)
    casos = [
        (rosto(v(0, 1, 0), det_score=0.5), "deteccao_fraca"),
        (rosto(v(0, 1, 0), recorte=liso), "imagem_borrada"),
        (rosto(v(0, 1, 0), largura=120), "rosto_pequeno"),
    ]
    for r, codigo in casos:
        rec.proximos = [r]
        with pytest.raises(ErroCadastro) as e:
            s.cadastrar_rosto(ANA, frame(), QUANDO)
        assert e.value.codigo == codigo and e.value.status == 422 and e.value.mensagem
    rec.proximos = [rosto(v(0, 1, 0), recorte=None)]
    with pytest.raises(ErroCadastro) as e:
        s.cadastrar_rosto(ANA, frame(), QUANDO)
    assert e.value.codigo == "imagem_invalida"
    assert banco.contar_rostos(conn) == antes


# ------------------------------------------------------ duplicidade no cadastro


def test_rosto_parecido_com_outro_aluno_e_recusado_sem_revelar_quem(cenario):
    s, rec, _, conn = cenario  # LUIS ja tem v(1, 0, 0)
    rec.proximos = [rosto(v(1, 0.1, 0))]  # cosseno ~0.995 com o do Luis
    with pytest.raises(ErroCadastro) as e:
        s.cadastrar_rosto(ANA, frame(), QUANDO)
    assert e.value.codigo == "rosto_parecido_com_outro_aluno" and e.value.status == 409
    assert LUIS not in (e.value.mensagem or "") and LUIS not in str(e.value)
    assert banco.contar_rostos(conn, ANA) == 0


def test_duplicidade_so_vale_para_outros_alunos_e_respeita_o_limiar(cenario, monkeypatch):
    s, rec, _, conn = cenario
    rec.proximos = [rosto(v(1, 0.1, 0))]
    assert s.cadastrar_rosto(LUIS, frame(), QUANDO) == {"rostos": 2}  # mesmo aluno: nao e duplicidade
    novo = v(1, 1.5, 0)
    sim = max(float(np.dot(novo, v(1, 0, 0))), float(np.dot(novo, v(1, 0.1, 0))))
    rec.proximos = [rosto(novo)]
    monkeypatch.setattr(config, "LIMIAR_DUPLICIDADE_CADASTRO", sim + 0.01)
    assert s.cadastrar_rosto(ANA, frame(), QUANDO) == {"rostos": 1}
    monkeypatch.setattr(config, "LIMIAR_DUPLICIDADE_CADASTRO", sim - 0.01)
    with pytest.raises(ErroCadastro):
        s.cadastrar_rosto(BIA, frame(), QUANDO)
    monkeypatch.setattr(config, "LIMIAR_DUPLICIDADE_CADASTRO", 2.0)  # desligado
    assert s.cadastrar_rosto(BIA, frame(), QUANDO) == {"rostos": 1}


# ------------------------------------------------------ limite de vetores por aluno


def test_limite_de_vetores_substitui_o_mais_antigo(cenario, monkeypatch, tmp_path):
    s, rec, _, conn = cenario
    monkeypatch.setattr(config, "VETORES_MAX_POR_ALUNO", 3)
    vetores = [v(0, 1, 0), v(0, 1, 0.1), v(0, 1, 0.2), v(0, 1, 0.3)]
    respostas = []
    for vet in vetores:
        rec.proximos = [rosto(vet)]
        respostas.append(s.cadastrar_rosto(ANA, frame(), QUANDO))
    assert [r["rostos"] for r in respostas] == [1, 2, 3, 3]
    assert respostas[3]["substituidos"] == 1 and "substituidos" not in respostas[2]
    assert banco.contar_rostos(conn, ANA) == 3
    guardados = [vec for aluno, vec in banco.carregar_catalogo(conn, "falso") if aluno == ANA]
    assert not any(np.allclose(g, vetores[0]) for g in guardados)  # o mais antigo saiu
    assert any(np.allclose(g, vetores[3]) for g in guardados)
    arquivos = [p for p in tmp_path.iterdir() if p.suffix == ".jpg"]
    assert len(arquivos) == banco.contar_rostos(conn)  # sem recorte orfao no disco
    assert LUIS in {a for a, _ in s._catalogo[ACADEMIA_PADRAO]}  # outros alunos intactos


# ------------------------------------------------------ concordancia com desconhecidos


def test_visitante_com_votos_esparsos_nao_e_confirmado_como_aluno(cenario):
    """Tres quadros desconhecidos para cada um que 'parece' o Luis: a trilha nao confirma."""
    s, rec, portal, _ = cenario
    for i in range(14):
        rec.proximos = [rosto(v(1, 0, 0) if i % 4 == 3 else v(0, 0, 1))]
        r = s.processar(T1, frame(), agora=i * 0.3)
        assert r["confirmados"] == []
    assert portal.chamadas == []


def test_metade_de_desconhecidos_ainda_confirma(cenario):
    s, rec, portal, _ = cenario
    seq = [v(0, 0, 1), v(1, 0, 0), v(0, 0, 1), v(1, 0, 0), v(1, 0, 0)]
    for i, vet in enumerate(seq):
        rec.proximos = [rosto(vet)]
        s.processar(T1, frame(), agora=i * 0.3)
    assert [c["studentId"] for c in portal.chamadas] == [LUIS]  # 3 votos / (3 + 2) = 0.6


def test_votos_antigos_saem_da_janela(cenario, monkeypatch):
    """Votos espacados por mais que a janela nao se somam (TTL grande so para manter a trilha viva)."""
    s, rec, portal, _ = cenario
    monkeypatch.setattr(s._terminal(T1).rastreador, "ttl_segundos", 100.0)
    rec.proximos = [rosto(MEIO)]  # similaridade media: pede 3 votos
    for t in (0.0, 4.0, 8.0, 12.0):
        s.processar(T1, frame(), agora=t)
    assert portal.chamadas == []
    for t in (12.3, 12.6):
        s.processar(T1, frame(), agora=t)
    assert len(portal.chamadas) == 1  # 3 votos dentro de 3 s


# ------------------------------------------------------ troca de pessoa na trilha


def test_trilha_confirmada_que_muda_de_rosto_e_verificada_de_novo(cenario):
    s, rec, portal, conn = cenario
    adicionar(conn, ANA, v(0, 1, 0))
    s.recarregar()
    rec.proximos = [rosto(v(1, 0, 0))]
    for i in range(11):  # confirma o Luis e segue vendo-o
        s.processar(T1, frame(), agora=i * 0.3)
    assert [c["studentId"] for c in portal.chamadas] == [LUIS]
    rec.proximos = [rosto(v(0, 1, 0))]  # a Ana assume a mesma trilha (mesma posicao)
    resp = [s.processar(T1, frame(), agora=3.3 + i * 0.3) for i in range(3)]
    assert [c["studentId"] for c in portal.chamadas] == [LUIS, ANA]
    assert {c["aluno_id"] for c in confirmacoes(resp)} == {ANA}


def test_mesma_pessoa_na_revisita_continua_confirmada(cenario):
    s, rec, portal, _ = cenario
    rec.proximos = [rosto(v(1, 0, 0))]
    quadros(s, 2)
    antes = rec.vetorizados
    quadros(s, 12, inicio=0.9)
    assert rec.vetorizados > antes  # foi revisitada
    assert len(portal.chamadas) == 1
    assert s._terminal(T1).rastreador.trilhas[0].confirmado == LUIS


# ------------------------------------------------------ portal fora do lock / falhas


def test_chamada_ao_portal_acontece_fora_do_lock_do_terminal(cenario):
    s, rec, portal, _ = cenario
    estados = []

    class Espia(Portal):
        def __call__(self, payload):
            estados.append(s._terminal(T1).lock.locked())
            return super().__call__(payload)

    s._enviar_match = Espia()
    rec.proximos = [rosto(v(1, 0, 0))]
    assert len(confirmacoes(quadros(s, 3))) == 1
    assert estados == [False]


def test_falha_total_do_envio_nao_marca_confirmacao_nem_cooldown(cenario, monkeypatch):
    s, rec, portal, conn = cenario
    portal.falha = OSError("sem rede")

    def quebra(*a, **k):
        raise RuntimeError("banco cheio")

    original = sync.enfileirar
    monkeypatch.setattr(sync, "enfileirar", quebra)
    rec.proximos = [rosto(v(1, 0, 0))]
    resp = quadros(s, 3)
    assert confirmacoes(resp) == []
    terminal = s._terminal(T1)
    assert terminal.ultima_confirmacao == {}
    assert terminal.rastreador.trilhas[0].confirmado is None
    # a rede volta: o mesmo rosto e confirmado e enviado sem esperar cooldown
    monkeypatch.setattr(sync, "enfileirar", original)
    portal.falha = None
    depois = quadros(s, 2, inicio=1.0)
    assert [c["aluno_id"] for c in confirmacoes(depois)] == [LUIS]


def test_cooldown_marcado_quando_foi_para_a_fila(cenario):
    s, rec, portal, conn = cenario
    portal.falha = OSError("sem rede")
    rec.proximos = [rosto(v(1, 0, 0))]
    quadros(s, 3)
    assert LUIS in s._terminal(T1).ultima_confirmacao
    assert sync.total_pendentes(conn) == 1


# ------------------------------------------------------ fila de inferencia


class Lento(ReconhecedorFalso):
    def __init__(self):
        super().__init__()
        self.liberar = threading.Event()
        self.entrou = threading.Event()

    def detectar_caixas(self, frame):
        self.entrou.set()
        assert self.liberar.wait(10)
        return super().detectar_caixas(frame)


def test_fila_curta_de_inferencia_devolve_ocupado(cenario):
    s, _, _, _ = cenario
    lento = Lento()
    s.reconhecedor = lento
    resultados = []

    def quadro(terminal):
        try:
            resultados.append(s.processar(terminal, frame(), agora=0.0)["estado"])
        except ServicoOcupado:
            resultados.append("ocupado")

    t1 = threading.Thread(target=quadro, args=("t-a",))
    t1.start()
    assert lento.entrou.wait(5)
    esperando = [threading.Thread(target=quadro, args=(f"t-{n}",)) for n in "bc"]
    for t in esperando:
        t.start()
    limite = time.time() + 5
    while s._esperando < config.FILA_MAX_INFERENCIA and time.time() < limite:
        time.sleep(0.01)
    assert s._esperando == config.FILA_MAX_INFERENCIA == 2
    with pytest.raises(ServicoOcupado):  # o quarto quadro nao entra na fila
        s.processar("t-d", frame(), agora=0.0)
    lento.liberar.set()
    for t in [t1, *esperando]:
        t.join(5)
    assert resultados == ["ocioso"] * 3 and s._esperando == 0


def test_espera_longa_demais_vira_ocupado_e_libera_a_vaga(cenario, monkeypatch):
    s, rec, *_ = cenario
    monkeypatch.setattr(config, "ESPERA_MAX_INFERENCIA_SEGUNDOS", 0.05)
    lento = Lento()
    s.reconhecedor = lento
    t = threading.Thread(target=lambda: s.processar("t-a", frame(), agora=0.0))
    t.start()
    assert lento.entrou.wait(5)
    with pytest.raises(ServicoOcupado):
        s.processar("t-b", frame(), agora=0.0)
    assert s._esperando == 0
    lento.liberar.set()
    t.join(5)
    s.reconhecedor = rec
    assert s.processar("t-c", frame(), agora=0.0)["estado"] == "ocioso"  # vaga devolvida


def test_vaga_e_devolvida_quando_a_inferencia_levanta_excecao(cenario):
    s, rec, *_ = cenario

    def quebra(_frame):
        raise RuntimeError("onnx")

    rec.detectar_caixas = quebra
    with pytest.raises(RuntimeError):
        s.processar(T1, frame(), agora=0.0)
    del rec.detectar_caixas
    assert s.processar(T1, frame(), agora=1.0)["estado"] == "ocioso"


def test_cadastro_tambem_passa_pela_fila(cenario):
    s, *_ = cenario
    s._esperando = config.FILA_MAX_INFERENCIA
    s._vaga.acquire()  # alguem esta inferindo e a fila esta cheia
    try:
        with pytest.raises(ServicoOcupado):
            s.cadastrar_rosto(ANA, frame(), QUANDO)
    finally:
        s._vaga.release()
        s._esperando = 0


def test_padroes_novos_da_config():
    assert config.MAX_VETORES_QUADRO == 3
    assert config.LARGURA_MIN_RECONHECER == 80
    assert config.LIMIAR_SIMILARIDADE == 0.45 and config.MARGEM_MINIMA == 0.08
    assert config.LARGURA_MIN_CADASTRO == 160
    assert config.MAX_PIXELS_CADASTRO == 12_000_000 and config.MAX_PIXELS_RECONHECER >= 2_073_600
    assert config.VETORES_MAX_POR_ALUNO == 8 and config.LIMIAR_DUPLICIDADE_CADASTRO == 0.55


# ------------------------------------------------------ log de calibracao


def linhas_json(caplog):
    return [json.loads(r.getMessage()) for r in caplog.records if r.name == "facial_vps.calibracao"]


def test_decisao_de_trilha_gera_log_json_sem_dados_pessoais(cenario, caplog):
    s, rec, portal, conn = cenario
    adicionar(conn, ANA, v(0.6, 0.8, 0))
    s.recarregar()
    caplog.set_level(logging.INFO, logger="facial_vps.calibracao")
    rec.proximos = [rosto(v(1, 0, 0))]
    quadros(s, 3)
    eventos = [e for e in linhas_json(caplog) if e["evt"] == "trilha"]
    assert len(eventos) == 1
    e = eventos[0]
    assert e["resultado"] == "confirmado" and e["aluno"] == LUIS[:8]
    assert e["melhor"] > 0.9 and e["segundo"] == pytest.approx(0.6, abs=0.01)
    assert e["largura"] == 200 and e["votos"] >= 2 and e["desconhecidos"] == 0
    assert set(e) >= {"melhor", "segundo", "largura", "det_score", "votos", "desconhecidos", "resultado"}
    texto = " ".join(r.getMessage() for r in caplog.records)
    assert LUIS not in texto and ANA not in texto


def test_trilha_de_desconhecido_loga_ao_expirar_e_cadastro_loga_metricas(cenario, caplog):
    s, rec, *_ = cenario
    caplog.set_level(logging.INFO, logger="facial_vps.calibracao")
    rec.proximos = [rosto(v(0, 0, 1))]
    quadros(s, 5)
    rec.proximos = []
    s.processar(T1, frame(), agora=20.0)
    assert [e["resultado"] for e in linhas_json(caplog) if e["evt"] == "trilha"] == ["desconhecido"]
    rec.proximos = [rosto(v(0, 1, 0), det_score=0.9)]
    s.cadastrar_rosto(ANA, frame(), QUANDO)
    cad = [e for e in linhas_json(caplog) if e["evt"] == "cadastro"][-1]
    assert cad["resultado"] == "ok" and cad["aluno"] == ANA[:8] and cad["nitidez"] > 0 and cad["det_score"] == 0.9
    assert ANA not in " ".join(r.getMessage() for r in caplog.records)


def test_log_de_calibracao_pode_ser_desligado(cenario, caplog, monkeypatch):
    s, rec, *_ = cenario
    monkeypatch.setattr(config, "LOG_CALIBRACAO", False)
    caplog.set_level(logging.INFO, logger="facial_vps.calibracao")
    rec.proximos = [rosto(v(1, 0, 0))]
    quadros(s, 3)
    assert linhas_json(caplog) == []
