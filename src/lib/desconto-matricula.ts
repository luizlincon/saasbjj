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

/**
 * Lê um número digitado em português: com vírgula, os pontos são milhar ("1.234,50"); sem vírgula, o ponto é decimal ("50.5" = 50,5,
 * nunca 505). Devolve NaN se não for número.
 */
export function lerNumeroBR(texto: string): number {
  const t = texto.trim().replace(/\s/g, "");
  if (!t) return Number.NaN;
  const normal = t.includes(",") ? t.replace(/\./g, "").replace(",", ".") : t;
  return /^\d+(\.\d+)?$/.test(normal) ? Number(normal) : Number.NaN;
}

/**
 * Desconto guardado depois de um reajuste do plano, para o valor cheio (cobrado + desconto) continuar igual ao preço do plano:
 * "somar" mexe igual no cheio e no cobrado (desconto fica); percentual escala os dois; "definir" põe o cobrado no preço novo, então
 * o desconto antigo deixa de existir.
 */
export function descontoAposReajuste(modo: "somar" | "percentual" | "definir", descontoAtual: number, quantia: number): number {
  if (!(descontoAtual > 0)) return 0;
  if (modo === "somar") return descontoAtual;
  if (modo === "percentual") return centavos(descontoAtual * (1 + quantia / 100));
  return 0;
}
