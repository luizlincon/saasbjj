import { daysBetween, toISODate } from "./format";

export const SIGNUP_FEE = 80;
export const SIGNUP_FEE_GRACE_DAYS = 10;

/**
 * Primeiro vencimento a partir do dia escolhido.
 * Se o dia já passou (ou é hoje), vai para o mês seguinte.
 */
export function firstDueDate(dueDay: number, from = new Date()): string {
  const base = new Date(from.getFullYear(), from.getMonth(), 1, 12);
  const candidate = new Date(base.getFullYear(), base.getMonth(), dueDay, 12);
  if (candidate.getTime() <= new Date(from.getFullYear(), from.getMonth(), from.getDate(), 12).getTime()) {
    candidate.setMonth(candidate.getMonth() + 1);
  }
  return toISODate(candidate);
}

/**
 * Regra da taxa de matrícula:
 * primeiro vencimento em até 10 dias → isento; acima disso → R$ 80,00.
 */
export function signupFeeFor(
  firstDue: string,
  today = new Date(),
  fee = SIGNUP_FEE,
  graceDays = SIGNUP_FEE_GRACE_DAYS,
) {
  const diff = daysBetween(today, firstDue);
  return diff > graceDays ? fee : 0;
}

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
