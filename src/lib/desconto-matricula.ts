// Desconto interno na matrícula: regras puras. Valores em reais com 2 casas. `monthly_amount` = o que é cobrado (já com desconto).

/** Cobrança mensal nunca abaixo disto (mesmo piso do cupom): valor menor é cortesia, que se faz de propósito, não por desconto. */
export const MENSALIDADE_MINIMA = 5;

const centavos = (v: number) => Math.round((v + Number.EPSILON) * 100) / 100;

export type ModoDesconto = "valor" | "percentual";

export interface EntradaDesconto {
  /** Valor mensal cobrado hoje (com o desconto atual). */
  mensalAtual: number;
  /** Desconto mensal já aplicado (0 se nunca teve). */
  descontoAtual: number;
  modo: ModoDesconto;
  /** R$ (modo `valor`) ou % de 0 a 100 (modo `percentual`) sobre o valor cheio. */
  quantia: number;
}

export type ResultadoDesconto =
  | { ok: true; cheio: number; desconto: number; novoMensal: number }
  | { ok: false; motivo: string };

/** Valor cheio da mensalidade (sem desconto algum). */
export const valorCheio = (mensalAtual: number, descontoAtual: number): number => centavos(mensalAtual + descontoAtual);

/**
 * Calcula o novo desconto sempre sobre o valor CHEIO (aplicar 10% duas vezes não dá 19%): `quantia` substitui o desconto atual.
 * Desconto 0 remove o desconto e volta ao valor cheio.
 */
export function calcularDesconto(e: EntradaDesconto): ResultadoDesconto {
  if (!Number.isFinite(e.quantia) || e.quantia < 0) return { ok: false, motivo: "Informe um desconto de zero ou mais." };
  if (!(e.mensalAtual > 0)) return { ok: false, motivo: "Matrícula sem valor mensal (cortesia): não há o que descontar." };
  const cheio = valorCheio(e.mensalAtual, e.descontoAtual);
  if (e.modo === "percentual" && e.quantia > 100) return { ok: false, motivo: "O percentual vai de 0 a 100." };
  const desconto = centavos(e.modo === "percentual" ? (cheio * e.quantia) / 100 : e.quantia);
  const novoMensal = centavos(cheio - desconto);
  if (novoMensal < MENSALIDADE_MINIMA) {
    return { ok: false, motivo: `A mensalidade não pode ficar abaixo de R$ ${MENSALIDADE_MINIMA},00 (valor cheio: R$ ${cheio.toFixed(2).replace(".", ",")}).` };
  }
  return { ok: true, cheio, desconto, novoMensal };
}

/**
 * Valor mensal ao renovar o ciclo (semestral/anual -> mensal): preço do plano menos o desconto guardado, nunca abaixo do piso
 * (e nunca acima do preço do plano).
 */
export function mensalNaRenovacao(precoDoPlano: number, descontoGuardado: number): number {
  if (!(descontoGuardado > 0)) return precoDoPlano;
  return centavos(Math.min(precoDoPlano, Math.max(MENSALIDADE_MINIMA, precoDoPlano - descontoGuardado)));
}

export const descricaoDoDesconto = (desconto: number, cheio: number): string => {
  if (!(desconto > 0)) return "Sem desconto";
  const pct = Math.round((desconto / cheio) * 1000) / 10;
  return `R$ ${desconto.toFixed(2).replace(".", ",")} por mês (${String(pct).replace(".", ",")}%)`;
};
