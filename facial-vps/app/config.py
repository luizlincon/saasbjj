"""Parametros ajustaveis do totem.

Todo valor numerico aqui pode ser sobrescrito por uma variavel de ambiente de
mesmo nome. Isso existe por um motivo pratico: os limiares de reconhecimento so
podem ser calibrados de verdade com a luz e a camera reais da academia, e isso
nao pode exigir editar codigo no balcao.
"""

from __future__ import annotations

import os
from datetime import datetime
from pathlib import Path
from zoneinfo import ZoneInfo

# --------------------------------------------------------------------------
# Leitura de ambiente
# --------------------------------------------------------------------------


def ler_float(nome: str, padrao: float) -> float:
    bruto = os.environ.get(nome)
    if bruto is None or bruto.strip() == "":
        return padrao
    try:
        return float(bruto)
    except ValueError:
        return padrao


def ler_int(nome: str, padrao: int) -> int:
    bruto = os.environ.get(nome)
    if bruto is None or bruto.strip() == "":
        return padrao
    try:
        return int(bruto)
    except ValueError:
        return padrao


def ler_texto(nome: str, padrao: str | None) -> str | None:
    bruto = os.environ.get(nome)
    if bruto is None or bruto.strip() == "":
        return padrao
    return bruto.strip()


# --------------------------------------------------------------------------
# Caminhos
# --------------------------------------------------------------------------

RAIZ = Path(__file__).resolve().parent.parent
DIR_DADOS = Path(ler_texto("DIR_DADOS", str(RAIZ / "dados")))
DIR_FACES = DIR_DADOS / "faces"
DIR_NAO_IDENTIFICADOS = DIR_DADOS / "nao_identificados"
CAMINHO_BANCO = DIR_DADOS / "banco.sqlite3"

# --------------------------------------------------------------------------
# Tempo
# --------------------------------------------------------------------------

FUSO = ZoneInfo(ler_texto("FUSO", "America/Sao_Paulo"))


def agora() -> datetime:
    """Horario local da academia, sempre com fuso explicito."""
    return datetime.now(FUSO)


# --------------------------------------------------------------------------
# Reconhecimento
#
# Os tres primeiros formam as travas contra falso positivo. Mexer neles sem
# entender o efeito e a forma mais rapida de o totem chamar um aluno pelo nome
# de outro na frente da turma.
# --------------------------------------------------------------------------

MODELO = ler_texto("MODELO", "buffalo_l")

#: Abaixo disso, ninguem e reconhecido. CALIBRACAO: LIMIAR_SIMILARIDADE (0.45) e MARGEM_MINIMA
#: (0.08) ficam como estao; so baixe depois de olhar os logs de decisao (melhor/segundo score,
#: logger `facial_vps.calibracao`) e a curva do `python -m app.vps.avaliar_offline`.
LIMIAR_SIMILARIDADE = ler_float("LIMIAR_SIMILARIDADE", 0.45)

#: Distancia minima entre o primeiro e o segundo colocado. Se dois alunos
#: ficam empatados, o sistema se recusa a decidir.
MARGEM_MINIMA = ler_float("MARGEM_MINIMA", 0.08)

#: Frames seguidos concordando antes de confirmar a presenca.
FRAMES_CONCORDANTES = ler_int("FRAMES_CONCORDANTES", 5)

#: Largura minima do rosto em pixels. Obriga a pessoa a se aproximar e evita
#: capturar quem esta treinando ao fundo.
LARGURA_MIN_ROSTO = ler_int("LARGURA_MIN_ROSTO", 110)

#: Silencio na tela apos confirmar um aluno.
COOLDOWN_SEGUNDOS = ler_int("COOLDOWN_SEGUNDOS", 8)

#: Quanto tempo a confirmacao fica na tela do totem. Uma pessoa passando de
#: kimono precisa conseguir ler o proprio nome sem parar de andar; se a
#: mensagem sumisse no frame seguinte, ninguem saberia se bateu presenca.
#: Uma pessoa nova chegando interrompe o destaque antes disso.
DESTAQUE_SEGUNDOS = ler_float("DESTAQUE_SEGUNDOS", 5.0)

DET_LARGURA = ler_int("DET_LARGURA", 640)
DET_ALTURA = ler_int("DET_ALTURA", 640)
DET_SIZE = (DET_LARGURA, DET_ALTURA)

# --------------------------------------------------------------------------
# Varias pessoas ao mesmo tempo (camera fixa num corredor)
# --------------------------------------------------------------------------
# O modo antigo olhava so o maior rosto e exigia 5 quadros seguidos. Aqui cada
# rosto vira uma "trilha" acompanhada de quadro em quadro, com voto proprio.

#: Largura minima (px) para tentar RECONHECER. Menor que a do cadastro de
#: proposito: quem passa pelo corredor nao precisa "chegar perto". O cadastro
#: exige mais (LARGURA_MIN_ROSTO como piso e LARGURA_MIN_CADASTRO).
#: ATENCAO: o ArcFace olha um recorte alinhado de 112x112; um rosto pequeno chega
#: ampliado e BORRADO (e o detector ainda redimensiona o quadro para DET_SIZE).
#: Abaixo de ~100 px o vetor fica pouco confiavel: prefira que a camera entregue mais
#: resolucao (1280x720 ou mais) a baixar este numero.
LARGURA_MIN_RECONHECER = ler_int("LARGURA_MIN_RECONHECER", 80)

#: Votos concordantes (quadros em que o mesmo aluno venceu) para confirmar uma pessoa.
VOTOS_POR_PESSOA = ler_int("VOTOS_POR_PESSOA", 3)

#: Caminho rapido: com este numero de votos E media de similaridade alta
#: (LIMIAR + SIMILARIDADE_RAPIDA_EXTRA), confirma antes.
VOTOS_RAPIDOS = ler_int("VOTOS_RAPIDOS", 2)
SIMILARIDADE_RAPIDA_EXTRA = ler_float("SIMILARIDADE_RAPIDA_EXTRA", 0.15)

#: Pelo menos esta fracao dos votos da trilha precisa ser do aluno vencedor.
CONCORDANCIA_MINIMA = ler_float("CONCORDANCIA_MINIMA", 0.75)

#: Uma trilha sem aparecer por este tempo e esquecida. Curto de proposito: quem entra no
#: lugar de quem saiu nao deve herdar o estado (confirmado, votos) da trilha dele.
TTL_TRILHA_SEGUNDOS = ler_float("TTL_TRILHA_SEGUNDOS", 1.0)

#: Quanto o centro do rosto pode andar entre dois quadros (em larguras de rosto) e ainda
#: ser a mesma trilha. Frouxo demais (era 1.0) faz quem se cruza trocar de trilha.
DISTANCIA_MAXIMA_TRILHA = ler_float("DISTANCIA_MAXIMA_TRILHA", 0.5)

#: Os votos de uma trilha valem so por esta janela (janela movel). Os VOTOS_POR_PESSOA
#: precisam cair dentro dela: um visitante parado nao acumula votos esparsos.
JANELA_VOTOS_SEGUNDOS = ler_float("JANELA_VOTOS_SEGUNDOS", 3.0)

#: Votos do vencedor / (todos os votos + quadros DESCONHECIDOS da trilha na janela) precisam
#: chegar a este minimo para confirmar.
CONCORDANCIA_COM_DESCONHECIDOS = ler_float("CONCORDANCIA_COM_DESCONHECIDOS", 0.5)

#: Quem ja esta confirmado e revisto a cada tanto tempo: se o rosto da trilha deixou de parecer
#: o da confirmacao (duas pessoas se cruzaram), a confirmacao e anulada e a trilha recomeca.
REVERIFICAR_SEGUNDOS = ler_float("REVERIFICAR_SEGUNDOS", 3.0)

#: Similaridade minima entre o rosto de agora e o da confirmacao para ser a MESMA pessoa.
#: Bem abaixo do limiar de reconhecimento: detecta troca de pessoa, nao exige foto perfeita.
LIMIAR_MESMA_PESSOA = ler_float("LIMIAR_MESMA_PESSOA", 0.35)

#: Mesmo aluno nao e reenviado ao portal por este tempo (o portal tambem trava duplicata).
COOLDOWN_ALUNO_SEGUNDOS = ler_int("COOLDOWN_ALUNO_SEGUNDOS", 60)

#: Teto de rostos vetorizados por quadro: limita o tempo de resposta com a sala cheia
#: (numa VPS de 1 CPU cada vetorizacao custa dezenas de ms).
MAX_VETORES_QUADRO = ler_int("MAX_VETORES_QUADRO", 3)

#: Bonus de similaridade para quem esta na turma da hora (so desempata; o limiar
#: continua valendo sobre a similaridade real).
BONUS_TURMA = ler_float("BONUS_TURMA", 0.04)

#: Depois de tantos quadros sem reconhecer, o rosto (visitante, pai, crianca de perfil) so e tentado de 3 em 3
#: quadros: nao vale gastar o tempo do quadro inteiro com quem nao esta cadastrado.
DESCONHECIDOS_ESPACAR = ler_int("DESCONHECIDOS_ESPACAR", 8)

# --- Pessoas nao reconhecidas (visitante, pai, crianca sem cadastro)

#: Quadros sem reconhecer (e sem nenhum voto) para a pessoa ser guardada como "nao identificada".
DESCONHECIDOS_REGISTRAR = ler_int("DESCONHECIDOS_REGISTRAR", 4)

#: Por quanto tempo a foto de quem nao foi reconhecido fica guardada (apagada sozinha depois disso).
RETENCAO_NAO_IDENTIFICADOS_HORAS = ler_int("RETENCAO_NAO_IDENTIFICADOS_HORAS", 24)

#: Teto de pessoas guardadas ao mesmo tempo (protege o disco e limita o dado guardado).
NAO_IDENTIFICADOS_MAX = ler_int("NAO_IDENTIFICADOS_MAX", 300)

#: Similaridade para considerar que um nao identificado e a mesma pessoa de um ja guardado (conta mais uma vez, nao duplica).
SIMILARIDADE_MESMO_DESCONHECIDO = ler_float("SIMILARIDADE_MESMO_DESCONHECIDO", 0.5)

#: Quanto tempo a lista da turma enviada pelo portal vale sem ser renovada.
CONTEXTO_TTL_SEGUNDOS = ler_int("CONTEXTO_TTL_SEGUNDOS", 180)

# --------------------------------------------------------------------------
# Qualidade do CADASTRO (foto de referencia)
#
# A foto de cadastro e a referencia daquele aluno: uma foto ruim, ou de outra
# pessoa, estraga o reconhecimento (e pode causar troca de identidade). Os
# minimos valem so no cadastro; o reconhecimento continua tolerante. Os padroes
# sao conservadores e NAO foram medidos com o modelo real: calibre com os logs de
# `cadastro` (logger `facial_vps.calibracao`) e com `python -m app.vps.avaliar_offline`.
# --------------------------------------------------------------------------

#: Largura minima do rosto no cadastro (px). O piso e LARGURA_MIN_ROSTO.
LARGURA_MIN_CADASTRO = ler_int("LARGURA_MIN_CADASTRO", 160)

#: Confianca minima do detector (det_score do SCRFD).
DET_SCORE_MIN_CADASTRO = ler_float("DET_SCORE_MIN_CADASTRO", 0.7)

#: Nitidez minima: variancia do Laplaciano do recorte alinhado (112x112, cinza).
NITIDEZ_MIN_CADASTRO = ler_float("NITIDEZ_MIN_CADASTRO", 40.0)

#: Brilho medio (0-255) do recorte: fora da faixa e escuro ou estourado demais.
BRILHO_MIN_CADASTRO = ler_float("BRILHO_MIN_CADASTRO", 45.0)
BRILHO_MAX_CADASTRO = ler_float("BRILHO_MAX_CADASTRO", 215.0)

#: Giro lateral maximo da cabeca (graus), estimado pelos 5 pontos do rosto. Sem pontos, nao e checado.
YAW_MAX_CADASTRO = ler_float("YAW_MAX_CADASTRO", 25.0)

#: Quantos vetores cada aluno pode ter. Com o limite atingido, o cadastro novo SUBSTITUI o mais
#: antigo (a aparencia recente vale mais e crianca cresce; recusar travaria o recadastro).
VETORES_MAX_POR_ALUNO = ler_int("VETORES_MAX_POR_ALUNO", 8)

#: Cosseno acima do qual o rosto novo e tido como o MESMO de OUTRO aluno ja cadastrado e e recusado.
#: Acima de 1.0 desliga a checagem (ex.: gemeos identicos).
LIMIAR_DUPLICIDADE_CADASTRO = ler_float("LIMIAR_DUPLICIDADE_CADASTRO", 0.55)

# --------------------------------------------------------------------------
# Concorrencia, tamanho de imagem e calibracao
# --------------------------------------------------------------------------

#: Quadros que podem ESPERAR a vez da inferencia (alem do que esta rodando). Mais que isso: 503 + Retry-After.
FILA_MAX_INFERENCIA = ler_int("FILA_MAX_INFERENCIA", 2)

#: Quanto um quadro espera a vez antes de desistir (503).
ESPERA_MAX_INFERENCIA_SEGUNDOS = ler_float("ESPERA_MAX_INFERENCIA_SEGUNDOS", 5.0)

#: Espera sugerida no cabecalho Retry-After (segundos).
RETRY_AFTER_SEGUNDOS = ler_int("RETRY_AFTER_SEGUNDOS", 1)

#: Maior imagem aceita (largura x altura), lida do cabecalho antes de decodificar.
#: Cadastro: foto de celular de 12 MP. Reconhecer: ate 1080p (2,07 MP).
MAX_PIXELS_CADASTRO = ler_int("MAX_PIXELS_CADASTRO", 12_000_000)
MAX_PIXELS_RECONHECER = ler_int("MAX_PIXELS_RECONHECER", 2_200_000)

#: Uma linha JSON por decisao de trilha e por cadastro (logger `facial_vps.calibracao`), sem nome
#: e so com 8 caracteres do UUID. Serve para calibrar os limiares com dados reais. `nao` desliga.
LOG_CALIBRACAO = (ler_texto("LOG_CALIBRACAO", "sim") or "sim").lower() not in ("nao", "0", "false", "desligado")

# --------------------------------------------------------------------------
# Presenca
# --------------------------------------------------------------------------

#: Uma presenca por aluno por janela. Tres horas permite treinar de manha e de
#: noite no mesmo dia, sem duplicar quem passou duas vezes na frente da camera.
JANELA_ANTIDUPLICATA_HORAS = ler_int("JANELA_ANTIDUPLICATA_HORAS", 3)

# --------------------------------------------------------------------------
# Camera e servidor
# --------------------------------------------------------------------------

INDICE_CAMERA = ler_int("INDICE_CAMERA", 0)
CAMERA_LARGURA = ler_int("CAMERA_LARGURA", 1280)
CAMERA_ALTURA = ler_int("CAMERA_ALTURA", 720)

HOST = ler_texto("HOST", "127.0.0.1")
PORTA = ler_int("PORTA", 8100)

# --------------------------------------------------------------------------
# LGPD
# --------------------------------------------------------------------------

#: Versao do termo de consentimento aceita pelo aluno. Trocar o texto do termo
#: exige subir esta versao, senao nao ha como provar o que cada um aceitou.
VERSAO_TERMO = ler_texto("VERSAO_TERMO", "1.0")

AVISO_TOTEM = (
    "Este ambiente utiliza reconhecimento facial para registro de presenca. "
    "Os dados biometricos sao armazenados localmente e usados apenas para "
    "esta finalidade."
)

# --------------------------------------------------------------------------
# Sincronizacao com o site futuro
# --------------------------------------------------------------------------

#: Enquanto for None, a outbox apenas acumula. O site ainda nao existe.
SYNC_URL = ler_texto("SYNC_URL", None)
SYNC_TIMEOUT_SEGUNDOS = ler_int("SYNC_TIMEOUT_SEGUNDOS", 10)


def garantir_diretorios() -> None:
    """Cria a estrutura de dados. Idempotente."""
    for caminho in (DIR_DADOS, DIR_FACES, DIR_NAO_IDENTIFICADOS):
        Path(caminho).mkdir(parents=True, exist_ok=True)


# --------------------------------------------------------------------------
# VPS
#
# Os dois segredos so existem em variavel de ambiente: nunca em codigo nem em
# arquivo versionado. Sem eles o servico se recusa a subir (ver app.vps).
# --------------------------------------------------------------------------

#: Compartilhado com o portal (FACIAL_SHARED_SECRET): cadastro, exclusao e a
#: chamada de volta ao portal.
SEGREDO_SITE = ler_texto("SEGREDO_SITE", None)

#: Assina os tokens de terminal que o portal entrega ao navegador.
SEGREDO_TERMINAL = ler_texto("SEGREDO_TERMINAL", None)

#: Rota do portal que aplica as regras de presenca. Sem ela, a fila so acumula.
URL_SITE_MATCH = ler_texto("URL_SITE_MATCH", None)

#: Origens de navegador autorizadas a chamar a API (CORS), separadas por virgula.
#: Necessario so quando o site e o servico ficam em dominios diferentes (ex.: site
#: em outro dominio, servico numa VPS). Vazio = nenhuma origem cruzada. Nunca `*`.
#: Cada origem e so esquema + dominio (+ porta), sem barra final: https://app.exemplo.com.br
def ler_origens(bruto: str | None) -> tuple[str, ...]:
    origens: list[str] = []
    for parte in (bruto or "").split(","):
        origem = parte.strip().rstrip("/")
        if not origem:
            continue
        if origem == "*" or "://" not in origem or "/" in origem.split("://", 1)[1]:
            raise ValueError(f"ORIGENS_PERMITIDAS invalida: {parte.strip()!r} (use https://dominio, sem caminho nem *)")
        origens.append(origem)
    return tuple(origens)


ORIGENS_PERMITIDAS = ler_origens(os.environ.get("ORIGENS_PERMITIDAS"))

#: Maior corpo aceito em qualquer upload de imagem (2 MB).
LIMITE_UPLOAD_BYTES = 2_097_152
