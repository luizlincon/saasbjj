import { proximoVencimento } from "@/lib/mensalidades";

/**
 * Cupom de MESES PAGOS (tipo `meses_pagos`): a academia dá N mensalidades de cortesia e, a partir do mês N+1, a cobrança volta ao
 * normal pelo Asaas. Só vale no cadastro interno (matrícula feita pela equipe); a matrícula pública nunca o enxerga.
 *
 * Regras (puras, sem banco):
 *  - os N meses nascem JÁ PAGOS, com valor R$ 0,00 (promoção: não soma no caixa nem no faturamento);
 *  - a matrícula guarda o valor REAL do plano em `monthly_amount`: o gerador usa o último vencimento + esse valor para criar o mês N+1;
 *  - só em matrícula mensal (semestral/anual já geram parcelas por conta própria) e sem taxa de matrícula.
 */

export const TIPO_MESES_PAGOS = "meses_pagos" as const;
export const MAXIMO_MESES_PAGOS = 12;

export interface PlanoDosMesesPagos {
  /** Vencimentos dos meses de cortesia, em ordem (o 1º é o da matrícula). */
  vencimentos: string[];
  /** Vencimento do 1º mês cobrado pelo Asaas (o mês seguinte ao último de cortesia). */
  primeiraCobrancaAsaas: string;
}

/** `primeiro` = vencimento da 1ª mensalidade (AAAA-MM-DD); `diaVencimento` = dia escolhido (1 a 31, ajustado ao fim do mês). */
export function planejarMesesPagos(primeiro: string, diaVencimento: number, meses: number): PlanoDosMesesPagos {
  if (!Number.isInteger(meses) || meses < 1 || meses > MAXIMO_MESES_PAGOS) {
    throw new Error(`Cupom com número de meses inválido (1 a ${MAXIMO_MESES_PAGOS}).`);
  }
  const vencimentos = [primeiro];
  for (let i = 1; i < meses; i++) vencimentos.push(proximoVencimento(vencimentos[i - 1] as string, diaVencimento, 1));
  return { vencimentos, primeiraCobrancaAsaas: proximoVencimento(vencimentos[meses - 1] as string, diaVencimento, 1) };
}
