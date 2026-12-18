/**
 * Parâmetros centrais do FlowFight Quest (Fase 9), editados pela administração em `/quest-admin`. Funções puras: o servidor lê a linha de
 * `quest_parametros` e aqui só se valida e se completa com os padrões. Valor ausente ou inválido NUNCA derruba o jogo: volta ao padrão.
 *
 * O que NÃO é parâmetro, de propósito: a idade de corte Kids/adulto (16, a mesma das faixas), os 4 graus por faixa e os pontos do ranking
 * (mudar no meio de uma temporada reescreveria a disputa). O GÁS por presença vale só para presenças DEPOIS da mudança: o extrato é imutável.
 */

export interface ParametrosDoQuest {
  /** GÁS que cada presença confirmada rende (só para as presenças futuras). */
  gasPorPresenca: number;
  /** Meses de um ciclo de graduação (1 grau a cada ciclo). */
  mesesPorCiclo: number;
  /** Duração da temporada do ranking, em meses. Precisa dividir o ano: 3, 4, 6 ou 12. */
  temporadaMeses: number;
  /** Quantas posições a lista pública do ranking mostra. */
  rankingTamanho: number;
  /** O ranking Kids está ligado? Desligado, as crianças não aparecem nem veem a lista. */
  rankingKidsAtivo: boolean;
}

export const PARAMETROS_PADRAO: Readonly<ParametrosDoQuest> = {
  gasPorPresenca: 10,
  mesesPorCiclo: 4,
  temporadaMeses: 4,
  rankingTamanho: 10,
  rankingKidsAtivo: true,
};

export const LIMITES_DOS_PARAMETROS = {
  gasPorPresenca: { min: 1, max: 100 },
  mesesPorCiclo: { min: 1, max: 12 },
  rankingTamanho: { min: 5, max: 50 },
} as const;

/** Durações de temporada aceitas (precisam dividir 12 para a temporada nunca cruzar o ano). */
export const TEMPORADAS_ACEITAS = [3, 4, 6, 12] as const;

const inteiroEntre = (valor: unknown, min: number, max: number, padrao: number): number => {
  const n = typeof valor === "string" && valor.trim() !== "" ? Number(valor) : valor;
  return typeof n === "number" && Number.isInteger(n) && n >= min && n <= max ? n : padrao;
};

/** Linha do banco (`quest_parametros`) → parâmetros válidos. Qualquer campo ruim ou ausente vira o padrão. */
export function normalizarParametros(
  linha: Record<string, unknown> | null | undefined,
): ParametrosDoQuest {
  const l = linha ?? {};
  const temporada = Number(l["temporada_meses"]);
  return {
    gasPorPresenca: inteiroEntre(
      l["gas_por_presenca"],
      LIMITES_DOS_PARAMETROS.gasPorPresenca.min,
      LIMITES_DOS_PARAMETROS.gasPorPresenca.max,
      PARAMETROS_PADRAO.gasPorPresenca,
    ),
    mesesPorCiclo: inteiroEntre(
      l["meses_por_ciclo"],
      LIMITES_DOS_PARAMETROS.mesesPorCiclo.min,
      LIMITES_DOS_PARAMETROS.mesesPorCiclo.max,
      PARAMETROS_PADRAO.mesesPorCiclo,
    ),
    temporadaMeses: (TEMPORADAS_ACEITAS as readonly number[]).includes(temporada)
      ? temporada
      : PARAMETROS_PADRAO.temporadaMeses,
    rankingTamanho: inteiroEntre(
      l["ranking_tamanho"],
      LIMITES_DOS_PARAMETROS.rankingTamanho.min,
      LIMITES_DOS_PARAMETROS.rankingTamanho.max,
      PARAMETROS_PADRAO.rankingTamanho,
    ),
    rankingKidsAtivo:
      typeof l["ranking_kids_ativo"] === "boolean"
        ? l["ranking_kids_ativo"]
        : PARAMETROS_PADRAO.rankingKidsAtivo,
  };
}

/** Parâmetros → linha do banco (para gravar). */
export function paraLinhaDoBanco(p: ParametrosDoQuest): Record<string, unknown> {
  return {
    gas_por_presenca: p.gasPorPresenca,
    meses_por_ciclo: p.mesesPorCiclo,
    temporada_meses: p.temporadaMeses,
    ranking_tamanho: p.rankingTamanho,
    ranking_kids_ativo: p.rankingKidsAtivo,
  };
}

/** Os problemas de um conjunto de parâmetros, em português, para a tela mostrar antes de salvar. Lista vazia = pode salvar. */
export function problemasDosParametros(p: ParametrosDoQuest): string[] {
  const erros: string[] = [];
  const L = LIMITES_DOS_PARAMETROS;
  const faixa = (v: number, min: number, max: number) =>
    Number.isInteger(v) && v >= min && v <= max;
  if (!faixa(p.gasPorPresenca, L.gasPorPresenca.min, L.gasPorPresenca.max))
    erros.push(
      `O GÁS por presença precisa ser um número inteiro de ${L.gasPorPresenca.min} a ${L.gasPorPresenca.max}.`,
    );
  if (!faixa(p.mesesPorCiclo, L.mesesPorCiclo.min, L.mesesPorCiclo.max))
    erros.push(
      `Os meses do ciclo de graduação precisam ser de ${L.mesesPorCiclo.min} a ${L.mesesPorCiclo.max}.`,
    );
  if (!(TEMPORADAS_ACEITAS as readonly number[]).includes(p.temporadaMeses))
    erros.push(
      `A temporada precisa ter ${TEMPORADAS_ACEITAS.join(", ")} meses (um número que divide o ano).`,
    );
  if (!faixa(p.rankingTamanho, L.rankingTamanho.min, L.rankingTamanho.max))
    erros.push(
      `A lista do ranking precisa mostrar de ${L.rankingTamanho.min} a ${L.rankingTamanho.max} posições.`,
    );
  return erros;
}

/** O que muda de verdade quando cada parâmetro é alterado, para a administração saber antes de salvar. */
export const EFEITO_DOS_PARAMETROS: Record<keyof ParametrosDoQuest, string> = {
  gasPorPresenca:
    "Vale só para as presenças registradas a partir de agora. O extrato de GÁS é imutável: o que já foi creditado não muda.",
  mesesPorCiclo:
    "Muda na hora o fim do ciclo de todos os alunos e quem aparece em “Prontos para avaliar”. Não gradua ninguém sozinho.",
  temporadaMeses:
    "Muda a janela da temporada do ranking já na próxima abertura. As ligas escalam com o tamanho da temporada.",
  rankingTamanho:
    "Quantas posições a lista pública mostra (a posição de cada um continua a verdadeira).",
  rankingKidsAtivo:
    "Desligado, as crianças somem do ranking e veem um aviso. As autorizações dos responsáveis ficam guardadas.",
};
