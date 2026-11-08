/**
 * Regra de multa e juros por atraso. A mesma conta que o Asaas faz: multa única sobre o valor + juros de mora
 * proporcionais aos dias (percentual ao mês dividido por 30).
 */

export interface RegraAtraso {
  /** Multa única, % do valor (0 a 2). */
  multa: number;
  /** Juros de mora, % ao mês (0 a 1). */
  jurosMensal: number;
}

export const MULTA_MAXIMA = 2;
export const JUROS_MAXIMO = 1;
export const REGRA_PADRAO: RegraAtraso = { multa: 2, jurosMensal: 1 };

const numero = (v: string): number => Number(v.trim().replace(",", "."));

/** Lê os campos da tela (aceita vírgula). Devolve o erro em português quando algo estiver fora do permitido. */
export function lerRegraAtraso(multa: string, jurosMensal: string): { ok: true; valor: RegraAtraso } | { ok: false; erro: string } {
  const m = numero(multa);
  const j = numero(jurosMensal);
  if (multa.trim() === "" || !Number.isFinite(m) || m < 0 || m > MULTA_MAXIMA) {
    return { ok: false, erro: `A multa precisa estar entre 0% e ${MULTA_MAXIMA}%.` };
  }
  if (jurosMensal.trim() === "" || !Number.isFinite(j) || j < 0 || j > JUROS_MAXIMO) {
    return { ok: false, erro: `Os juros precisam estar entre 0% e ${JUROS_MAXIMO}% ao mês.` };
  }
  return { ok: true, valor: { multa: Math.round(m * 100) / 100, jurosMensal: Math.round(j * 100) / 100 } };
}

const arredonda = (v: number) => Math.round(v * 100) / 100;

/** Quanto o cliente paga se quitar com `dias` de atraso. Sem atraso (0 dias), é só o valor original. */
export function valorComAtraso(valor: number, dias: number, regra: RegraAtraso) {
  if (dias <= 0) return { original: valor, multa: 0, juros: 0, total: valor };
  const multa = arredonda(valor * (regra.multa / 100));
  const juros = arredonda(valor * (regra.jurosMensal / 100 / 30) * dias);
  return { original: valor, multa, juros, total: arredonda(valor + multa + juros) };
}

/** Campos de multa e juros no formato do Asaas (omite o que for zero). */
export function camposAsaas(regra: RegraAtraso): { fine?: { value: number }; interest?: { value: number } } {
  return {
    ...(regra.multa > 0 ? { fine: { value: regra.multa } } : {}),
    ...(regra.jurosMensal > 0 ? { interest: { value: regra.jurosMensal } } : {}),
  };
}
