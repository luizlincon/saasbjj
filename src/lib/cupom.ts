/**
 * Cupom de desconto da matrícula. Regras (puras, sem banco):
 *  - vale SÓ na primeira mensalidade da matrícula (as seguintes saem pelo valor normal do plano);
 *  - desconta da mensalidade, nunca da taxa de matrícula;
 *  - a primeira cobrança nunca fica abaixo de R$ 5,00 (mínimo que o Asaas aceita).
 */

export const COBRANCA_MINIMA = 5;

export type TipoCupom = "percentual" | "valor" | "meses_pagos";

export interface CupomRegra {
  tipo: TipoCupom;
  valor: number;
  ativo: boolean;
  validade_ate: string | null;
  limite_usos: number | null;
  usos: number;
  /** Quantas vezes o MESMO CPF pode usar (padrão 1). */
  max_usos_por_cpf?: number | null;
}

export const MAXIMO_USOS_POR_CPF = 10;

/** Valor lido do banco (ou ausente, se a migration ainda não foi aplicada) → 1 a 10. Qualquer coisa estranha vale 1 (o mais restrito). */
export function usosPorCpf(valor: unknown): number {
  const n = Number(valor);
  return Number.isInteger(n) && n >= 1 && n <= MAXIMO_USOS_POR_CPF ? n : 1;
}

const arred = (n: number) => Math.round(n * 100) / 100;

/** `promo10 ` → `PROMO10`. Aceita letras, números, `-` e `_` (3 a 30). Devolve `null` se não parece um código. */
export function normalizarCodigo(bruto: string | null | undefined): string | null {
  const c = (bruto ?? "").trim().toUpperCase().replace(/\s+/g, "");
  return /^[A-Z0-9_-]{3,30}$/.test(c) ? c : null;
}

/** Mensagem de por que o cupom não vale agora, ou `null` se vale. `hoje` = data de Brasília (AAAA-MM-DD). */
export function motivoCupomInvalido(c: CupomRegra, hoje: string): string | null {
  if (!c.ativo) return "Este cupom não está mais ativo.";
  if (c.validade_ate && c.validade_ate < hoje) return "Este cupom venceu.";
  if (c.limite_usos !== null && c.usos >= c.limite_usos) return "Este cupom esgotou.";
  return null;
}

export interface ResultadoCupom {
  desconto: number;
  /** Valor da 1ª cobrança: mensalidade com desconto + taxa de matrícula. */
  total: number;
}

/** Aplica o cupom à 1ª mensalidade. O desconto é limitado para a 1ª cobrança não passar de R$ 5,00 para baixo. */
export function aplicarCupom(c: Pick<CupomRegra, "tipo" | "valor">, mensalidade: number, taxa: number): ResultadoCupom {
  const bruto = c.tipo === "percentual" ? arred((mensalidade * c.valor) / 100) : arred(c.valor);
  const maximo = Math.max(0, arred(mensalidade + taxa - COBRANCA_MINIMA));
  const desconto = Math.min(bruto, mensalidade, maximo);
  return { desconto: arred(desconto), total: arred(mensalidade - desconto + taxa) };
}

const reais = (n: number) => n.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

export function descricaoCupom(c: Pick<CupomRegra, "tipo" | "valor">): string {
  if (c.tipo === "meses_pagos") return `${c.valor} ${c.valor === 1 ? "mês pago" : "meses pagos"} (só cadastro interno)`;
  return c.tipo === "percentual" ? `${String(c.valor).replace(".", ",")}% de desconto na 1ª mensalidade` : `${reais(c.valor)} de desconto na 1ª mensalidade`;
}
