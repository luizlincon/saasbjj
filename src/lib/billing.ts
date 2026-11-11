import { daysBetween } from "./format";
import { proximoVencimentoApos } from "./mensalidades";

export const SIGNUP_FEE = 80;
/** Descrição da cobrança da taxa de matrícula (o gerador de mensalidades usa o prefixo para não contá-la como parcela). */
export const PREFIXO_TAXA_MATRICULA = "Taxa de matrícula";

/**
 * Regra da entrada (matrícula) — a taxa de matrícula é ÚNICA e existe para o aluno nunca ficar um mês sem pagar nada:
 *  - dia de vencimento ainda neste mês (hoje vale) → a 1ª cobrança é a mensalidade, no vencimento, sem taxa;
 *  - dia que já passou (a mensalidade só nasce no mês que vem) → paga-se a TAXA agora, no mês atual, e a 1ª mensalidade
 *    vem no vencimento escolhido. As mensalidades seguintes o gerador cria sozinho a partir da última cobrança.
 * Datas em Brasília (`hojeISO` = `brtParts(new Date()).todayISO`).
 */
export interface PlanoDeEntrada {
  /** Vencimento da 1ª mensalidade (dia escolhido). */
  vencimentoMensalidade: string;
  /** A 1ª cobrança é só a taxa de matrícula (a mensalidade vem no mês seguinte). */
  soTaxa: boolean;
  taxa: number;
  /** Vencimento da 1ª cobrança: hoje (só taxa) ou o da mensalidade. */
  vencimentoCobranca: string;
}

export function planoDeEntrada(dueDay: number, hojeISO: string, fee = SIGNUP_FEE): PlanoDeEntrada {
  const vencimentoMensalidade = proximoVencimentoApos(hojeISO, dueDay);
  const soTaxa = vencimentoMensalidade.slice(0, 7) !== hojeISO.slice(0, 7);
  return { vencimentoMensalidade, soTaxa, taxa: soTaxa ? fee : 0, vencimentoCobranca: soTaxa ? hojeISO : vencimentoMensalidade };
}

/** Valor da 1ª cobrança: só a taxa (sem desconto) ou a mensalidade com o desconto do cupom. */
export function valorPrimeiraCobranca(mensalidade: number, descontoCupom: number, plano: PlanoDeEntrada): number {
  return plano.soTaxa ? plano.taxa : round2(mensalidade - descontoCupom);
}

export const MENSAGEM_CUPOM_SO_TAXA =
  "O cupom vale na 1ª mensalidade. Com o vencimento no mês que vem, a primeira cobrança é a taxa de matrícula: escolha um dia deste mês para usar o cupom.";

export type LateBreakdown = {
  original: number;
  lateFee: number;
  interest: number;
  total: number;
  daysLate: number;
};

/**
 * Cálculo interno de multa e juros.
 * Agora pode aceitar configurações do banco.
 */
export function lateBreakdown(
  amount: number,
  dueDate: string,
  config?: { lateFeePercent: number; dailyInterestPercent: number },
  today = new Date(),
): LateBreakdown {
  const lateFeePercent = config?.lateFeePercent ?? 2; // Default 2%
  const dailyInterestPercent = config?.dailyInterestPercent ?? 0.033; // Default ~1% / mês
  
  const daysLate = Math.max(0, daysBetween(dueDate, today));
  if (daysLate === 0) {
    return { original: amount, lateFee: 0, interest: 0, total: amount, daysLate: 0 };
  }
  const lateFee = round2(amount * (lateFeePercent / 100));
  const interest = round2(amount * (dailyInterestPercent / 100) * daysLate);
  return {
    original: amount,
    lateFee,
    interest,
    total: round2(amount + lateFee + interest),
    daysLate,
  };
}

function round2(v: number) {
  return Math.round(v * 100) / 100;
}

/** Sugestão de upgrade a partir da frequência semanal real. */
export function upgradeSuggestion(
  planCode: string,
  weeklyFrequency: number,
): { suggest: "competidor" | "elite"; reason: string } | null {
  if (planCode === "guerreiro" && weeklyFrequency >= 3) {
    return weeklyFrequency >= 4
      ? { suggest: "elite", reason: `Treinando ${weeklyFrequency}x por semana no plano 2x` }
      : { suggest: "competidor", reason: `Treinando ${weeklyFrequency}x por semana no plano 2x` };
  }
  if (planCode === "competidor" && weeklyFrequency >= 4) {
    return { suggest: "elite", reason: `Treinando ${weeklyFrequency}x por semana no plano 3x` };
  }
  return null;
}
