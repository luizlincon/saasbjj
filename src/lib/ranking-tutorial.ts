import {
  BONUS_MES,
  BONUS_SEMANA,
  BONUS_SEQUENCIA,
  LIGAS,
  META_MENSAL,
  META_SEMANAL,
  PONTOS_POR_AULA,
  TETO_SEQUENCIA,
} from "./ranking";

/** Tutorial do jogo da presença. Os números vêm das mesmas constantes que calculam os pontos: o texto nunca desatualiza. */
export interface PassoDoTutorial {
  peca: string;
  titulo: string;
  texto: string;
}

export const CHAVE_TUTORIAL_RANKING = "progressive:ranking-tutorial-visto";

export const PASSOS_DO_TUTORIAL: readonly PassoDoTutorial[] = [
  {
    peca: "♟",
    titulo: "Bem-vindo ao Jogo da Presença",
    texto: "Treinar também é um jogo! Cada aula que você faz é uma jogada: ela rende troféus e te leva para ligas mais altas. Não precisa de celular na mão durante o treino, o jogo roda sozinho com a sua presença.",
  },
  {
    peca: "♞",
    titulo: "Jogada: cada aula vale troféus",
    texto: `Você ganha ${PONTOS_POR_AULA} troféus por dia com presença registrada (facial, check-in ou chamada). Duas aulas no mesmo dia contam como uma.`,
  },
  {
    peca: "♜",
    titulo: "Baú da semana",
    texto: `Fez ${META_SEMANAL} aulas na semana (de segunda a domingo)? Abre o baú: +${BONUS_SEMANA} troféus. Se repetir semana após semana, o baú vem maior: +${BONUS_SEQUENCIA} a mais por semana seguida, até +${TETO_SEQUENCIA * BONUS_SEQUENCIA}. Faltou uma semana? A sequência volta ao começo.`,
  },
  {
    peca: "♝",
    titulo: "Baú do mês",
    texto: `Chegou a ${META_MENSAL} aulas no mês? Baú especial de +${BONUS_MES} troféus.`,
  },
  {
    peca: "♛",
    titulo: "Ligas: do Peão ao Rei",
    texto: `Seus troféus do mês definem sua liga: ${LIGAS.map((l) => `${l.peca} ${l.nome}`).join(", ")}. A temporada recomeça todo mês, então todo mundo tem chance de chegar ao Rei. A aba "Este ano" soma a temporada inteira.`,
  },
  {
    peca: "♚",
    titulo: "É um jogo de constância",
    texto: "O ranking mostra quem mais treina, não quem é mais forte: faixa não conta pontos. Você só aparece se entrar, mostramos seu primeiro nome com a inicial do sobrenome, sua foto de perfil e seus troféus. Pode sair quando quiser.",
  },
];
