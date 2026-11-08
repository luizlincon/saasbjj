import type { Belt } from "@/lib/checkmat";

/**
 * Evolução do aluno até a próxima faixa. Funções puras: quem consulta o banco (`carregar-evolucao.ts`)
 * entrega os números, e aqui só se faz a conta. Todas as datas são `YYYY-MM-DD` (calendário de Brasília).
 */

const PROXIMA: Record<Belt, Belt | null> = {
  // Infantil: a Branca é tratada à parte (depende da idade). Verde e Preta passa para a Azul aos 16 anos.
  branca: "azul",
  cinza_e_branca: "cinza",
  cinza: "cinza_e_preta",
  cinza_e_preta: "amarela_e_branca",
  amarela_e_branca: "amarela",
  amarela: "amarela_e_preta",
  amarela_e_preta: "laranja_e_branca",
  laranja_e_branca: "laranja",
  laranja: "laranja_e_preta",
  laranja_e_preta: "verde_e_branca",
  verde_e_branca: "verde",
  verde: "verde_e_preta",
  verde_e_preta: "azul",
  // Adulto.
  azul: "roxa",
  roxa: "marrom",
  marrom: "preta",
  preta: null,
  // Valores antigos, fora de uso.
  coral: null,
  vermelha: null,
};

/**
 * Faixa seguinte na ordem da academia. A Branca depende do grupo: até 15 anos vai para a Cinza e Branca, a partir
 * de 16 (ou sem data de nascimento) vai para a Azul. `null` na Preta.
 */
export function proximaFaixa(belt: Belt, infantil = false): Belt | null {
  if (belt === "branca" && infantil) return "cinza_e_branca";
  return PROXIMA[belt];
}

export interface RegraGraduacao {
  aulas_para_proxima: number;
  meses_minimos: number;
}

export interface EntradaEvolucao {
  belt: Belt;
  degree: number;
  /** Início do aluno na academia (referência quando ainda não há graduação registrada). */
  inicioISO: string;
  ultimaGraduacaoISO: string | null;
  /** Presenças (dias distintos) desde a última graduação, ou desde o início se não houver. */
  presencasDesdeUltima: number;
  regra: RegraGraduacao | null;
  hojeISO: string;
  /** Aluno de até 15 anos (faixas infantis). Só muda o destino da Branca. */
  infantil?: boolean;
}

export interface Evolucao {
  aulasFeitas: number;
  /** `null`: sem regra cadastrada, regra zerada ou faixa final (não há meta de aulas). */
  aulasNecessarias: number | null;
  /** 0..100, arredondado para baixo: só chega a 100 quando a meta de aulas foi batida. */
  percentual: number;
  mesesDesdeUltima: number;
  mesesMinimosOk: boolean;
  proximaFaixa: Belt | null;
  /** Aulas E meses mínimos cumpridos. Nunca verdadeiro sem meta de aulas. */
  pronto: boolean;
}

function partes(iso: string): [number, number, number] {
  const [a, m, d] = iso.split("-").map(Number) as [number, number, number];
  return [a, m, d];
}

/**
 * Meses de calendário inteiros entre duas datas, sem passar do dia: de 15/01 a 15/02 é 1 mês; de 31/01 a
 * 28/02 ainda é 0 (o dia 31 não chegou). Data final anterior à inicial dá 0.
 */
export function mesesCompletosEntre(deISO: string, ateISO: string): number {
  const [a1, m1, d1] = partes(deISO);
  const [a2, m2, d2] = partes(ateISO);
  const meses = (a2 - a1) * 12 + (m2 - m1) - (d2 < d1 ? 1 : 0);
  return Math.max(0, meses);
}

export function calcularEvolucao(e: EntradaEvolucao): Evolucao {
  const aulasFeitas = Math.max(0, Math.floor(e.presencasDesdeUltima));
  const proxima = proximaFaixa(e.belt, e.infantil ?? false);
  const mesesDesdeUltima = mesesCompletosEntre(e.ultimaGraduacaoISO ?? e.inicioISO, e.hojeISO);
  const mesesMinimosOk = mesesDesdeUltima >= (e.regra?.meses_minimos ?? 0);

  const necessarias =
    e.regra && e.regra.aulas_para_proxima > 0 && proxima ? e.regra.aulas_para_proxima : null;
  if (necessarias === null) {
    return {
      aulasFeitas,
      aulasNecessarias: null,
      percentual: 0,
      mesesDesdeUltima,
      mesesMinimosOk,
      proximaFaixa: proxima,
      pronto: false,
    };
  }

  return {
    aulasFeitas,
    aulasNecessarias: necessarias,
    percentual: Math.min(100, Math.floor((aulasFeitas / necessarias) * 100)),
    mesesDesdeUltima,
    mesesMinimosOk,
    proximaFaixa: proxima,
    pronto: aulasFeitas >= necessarias && mesesMinimosOk,
  };
}

/** Presenças (dias distintos) no ano civil de `hojeISO`. */
export function presencasNoAno(datasISO: string[], hojeISO: string): number {
  const ano = hojeISO.slice(0, 4);
  return new Set(datasISO.filter((d) => d.startsWith(ano))).size;
}
