/**
 * Textos do FlowQuest que mudam entre crianças e adultos (Fase 10). Um só lugar, sempre com as DUAS versões:
 *  - Kids: lúdica, positiva e simples ("campeão", frases curtas, sem termos técnicos).
 *  - Adulto: objetiva, mantendo a identidade do jogo, sem infantilizar.
 * O que não muda entre os dois fica no próprio componente. O teste garante que toda frase tem as duas versões, e que são diferentes.
 */

export type TipoDeJogador = "kids" | "adulto";

interface Variantes {
  kids: string;
  adulto: string;
}

export const TEXTOS = {
  painelTitulo: { kids: "Bora treinar, campeão!", adulto: "Sua jornada na FlowFight" },
  painelSubtitulo: {
    kids: "Cada aula faz o Flowzinho crescer com você.",
    adulto: "Flowzinho acompanha a sua evolução, aula a aula.",
  },
  festaGrauTitulo: { kids: "Parabéns, campeão!", adulto: "Parabéns pela evolução!" },
  festaMedalhaTitulo: { kids: "Que demais, campeão!", adulto: "Conquista desbloqueada!" },
  festaItemTitulo: { kids: "Que demais, campeão!", adulto: "Item desbloqueado!" },
  abrindoBau: { kids: "Abrindo o baú…", adulto: "Abrindo…" },
  medalhasIntro: {
    kids: "Junte medalhas treinando e cumprindo os desafios!",
    adulto:
      "As medalhas reconhecem a sua constância. Elas nunca mudam a sua faixa ou os seus graus.",
  },
  recompensasIntro: {
    kids: "Junte GÁS treinando e ganhe baús com itens para o Flowzinho! Abrir baú não gasta o seu GÁS.",
    adulto:
      "A cada marco de GÁS um baú é liberado. Abrir baú não gasta o seu GÁS e itens nunca mudam a sua graduação.",
  },
  metaBatida: { kids: "Meta batida! Que campeão!", adulto: "Meta do mês batida!" },
  rankingTitulo: { kids: "Ranking Kids", adulto: "Ranking dos adultos" },
  rankingVazio: {
    kids: "Ninguém na lista ainda neste período. Peça ao responsável para autorizar e seja o primeiro!",
    adulto: "Ninguém na lista ainda neste período.",
  },
  cicloFechouKids: { kids: "Seu ciclo fechou! Fale com o professor.", adulto: "Seu ciclo fechou." },
} as const satisfies Record<string, Variantes>;

export type ChaveDeTexto = keyof typeof TEXTOS;

/** A frase na versão certa para quem está jogando. */
export function texto(chave: ChaveDeTexto, tipo: TipoDeJogador): string {
  return TEXTOS[chave][tipo];
}

/** "Seu ciclo fechou": a criança recebe a instrução direta; o adulto, a duração do ciclo (que é um parâmetro da administração). */
export function cicloFechou(tipo: TipoDeJogador, mesesPorCiclo: number): string {
  if (tipo === "kids") return TEXTOS.cicloFechouKids.kids;
  return `Seu ciclo de ${mesesPorCiclo} ${mesesPorCiclo === 1 ? "mês" : "meses"} fechou.`;
}
