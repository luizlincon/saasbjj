import type { BillingCycle } from "@/lib/checkmat";

/** Reajuste de preços dos planos. Funções puras: o banco fica em `reajuste.server.ts`. */

export type ModoReajuste = "somar" | "percentual" | "definir";

export interface PedidoReajuste {
  /** `null` = todos os planos. */
  planIds: string[] | null;
  ciclos: BillingCycle[];
  modo: ModoReajuste;
  /** Reais (somar/definir) ou % (percentual). Para `somar` e `percentual` pode ser negativo (desconto). */
  quantia: number;
}

const arredonda = (v: number) => Math.round(v * 100) / 100;

/** Novo valor mensal. `null` se o resultado não fizer sentido (zero ou negativo). */
export function novoValor(atual: number, modo: ModoReajuste, quantia: number): number | null {
  const v = modo === "somar" ? atual + quantia : modo === "percentual" ? atual * (1 + quantia / 100) : quantia;
  const r = arredonda(v);
  return Number.isFinite(r) && r > 0 ? r : null;
}

export interface PrecoDoPlano {
  priceId: string;
  planId: string;
  planName: string;
  cycle: BillingCycle;
  months: number;
  monthly: number;
}

export interface ItemReajuste {
  priceId: string;
  planId: string;
  planName: string;
  cycle: BillingCycle;
  months: number;
  de: number;
  para: number;
  /** Alunos com matrícula nesse plano e ciclo (ativa, pendente ou suspensa). */
  alunos: number;
}

/** Monta a lista do que vai mudar. Preços que ficariam inválidos ou sem diferença ficam de fora e voltam em `ignorados`. */
export function montarReajuste(
  precos: PrecoDoPlano[],
  alunosPorPlanoECiclo: Map<string, number>,
  pedido: PedidoReajuste,
): { itens: ItemReajuste[]; ignorados: string[] } {
  const itens: ItemReajuste[] = [];
  const ignorados: string[] = [];
  for (const p of precos) {
    if (pedido.planIds && !pedido.planIds.includes(p.planId)) continue;
    if (!pedido.ciclos.includes(p.cycle)) continue;
    const para = novoValor(p.monthly, pedido.modo, pedido.quantia);
    if (para === null) {
      ignorados.push(`${p.planName} (${p.cycle}): o novo valor ficaria zerado ou negativo`);
      continue;
    }
    if (para === p.monthly) continue;
    itens.push({
      priceId: p.priceId,
      planId: p.planId,
      planName: p.planName,
      cycle: p.cycle,
      months: p.months,
      de: p.monthly,
      para,
      alunos: alunosPorPlanoECiclo.get(`${p.planId}:${p.cycle}`) ?? 0,
    });
  }
  return { itens, ignorados };
}

/** Total do ciclo (o que a tabela de preços guarda em `total_amount`). */
export const totalDoCiclo = (mensal: number, meses: number) => arredonda(mensal * meses);
