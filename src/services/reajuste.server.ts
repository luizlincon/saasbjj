import type { SupabaseClient } from "@supabase/supabase-js";
import type { BillingCycle } from "@/lib/checkmat";
import { descontoAposReajuste } from "@/lib/desconto-matricula";
import {
  montarReajuste,
  novoValor,
  totalDoCiclo,
  type ItemReajuste,
  type PedidoReajuste,
  type PrecoDoPlano,
} from "@/lib/reajuste";

/**
 * Reajuste de preços dos planos. `preverReajuste` só calcula (a tela mostra "existem N alunos nesse plano, deseja
 * alterar?"); `aplicarReajuste` grava, e só depois da confirmação. Nada muda nas cobranças que já foram geradas: o
 * valor novo vale a partir da PRÓXIMA mensalidade de cada aluno.
 */

/** Matrículas que ainda cobram: ativa, pendente (aguardando o 1º pagamento) e suspensa (travada, volta a cobrar). */
const STATUS_QUE_COBRAM = ["ativa", "pendente", "suspensa"];

type Linha = Record<string, any>;

async function carregar(supabase: SupabaseClient, pedido: PedidoReajuste) {
  const { data: precosDb, error } = await supabase
    .from("plan_prices")
    .select("id, plan_id, cycle, months, monthly_amount, plans(name)")
    .eq("active", true);
  if (error) throw error;
  const precos: PrecoDoPlano[] = ((precosDb ?? []) as Linha[]).map((p) => ({
    priceId: String(p["id"]),
    planId: String(p["plan_id"]),
    planName: String((p["plans"] as Linha | null)?.["name"] ?? "Plano"),
    cycle: p["cycle"] as BillingCycle,
    months: Number(p["months"]),
    monthly: Number(p["monthly_amount"]),
  }));

  const { data: matriculas, error: eM } = await supabase
    .from("enrollments")
    .select("id, plan_id, cycle, monthly_amount")
    .in("status", STATUS_QUE_COBRAM);
  if (eM) throw eM;
  const lista = (matriculas ?? []) as Linha[];
  const contagem = new Map<string, number>();
  for (const m of lista) {
    const k = `${m["plan_id"]}:${m["cycle"]}`;
    contagem.set(k, (contagem.get(k) ?? 0) + 1);
  }
  return { ...montarReajuste(precos, contagem, pedido), matriculas: lista };
}

export async function preverReajuste(deps: { supabase: SupabaseClient; pedido: PedidoReajuste }) {
  const { itens, ignorados } = await carregar(deps.supabase, deps.pedido);
  return { itens, ignorados, totalAlunos: itens.reduce((s, i) => s + i.alunos, 0) };
}

export async function aplicarReajuste(deps: {
  supabase: SupabaseClient;
  pedido: PedidoReajuste;
  aplicarAosAlunos: boolean;
  usuarioId: string;
}): Promise<{ planos: number; alunos: number }> {
  const { supabase, pedido } = deps;
  const { itens, matriculas } = await carregar(supabase, pedido);
  let alunos = 0;

  // Descontos internos guardados na matrícula (coluna da migration de desconto; sem ela o mapa fica vazio e tudo segue como antes).
  const descontos = new Map<string, number>();
  if (deps.aplicarAosAlunos) {
    const { data: comDesconto, error: eDesc } = await supabase.from("enrollments").select("id, desconto_mensal").gt("desconto_mensal", 0);
    if (!eDesc) for (const r of (comDesconto ?? []) as Array<Record<string, unknown>>) {
      const d = Number(r["desconto_mensal"]);
      if (Number.isFinite(d) && d > 0) descontos.set(String(r["id"]), d);
    }
  }

  for (const item of itens as ItemReajuste[]) {
    const { error } = await supabase
      .from("plan_prices")
      .update({ monthly_amount: item.para, total_amount: totalDoCiclo(item.para, item.months) })
      .eq("id", item.priceId);
    if (error) throw error;

    let afetados = 0;
    if (deps.aplicarAosAlunos) {
      // Cada aluno recebe o MESMO reajuste sobre o valor dele (quem tem desconto combinado continua com o desconto).
      for (const m of matriculas) {
        if (String(m["plan_id"]) !== item.planId || m["cycle"] !== item.cycle) continue;
        // Cortesia (valor zero) não entra no reajuste: um aumento de "R$ X a mais" tiraria a isenção sem ninguém decidir isso.
        if (!(Number(m["monthly_amount"]) > 0)) continue;
        const novo = novoValor(Number(m["monthly_amount"]), pedido.modo, pedido.quantia);
        if (novo === null || novo === Number(m["monthly_amount"])) continue;
        const descontoAtual = descontos.get(String(m["id"])) ?? 0;
        const { error: eM } = await supabase
          .from("enrollments")
          .update(descontoAtual > 0 ? { monthly_amount: novo, desconto_mensal: descontoAposReajuste(pedido.modo, descontoAtual, pedido.quantia) } : { monthly_amount: novo })
          .eq("id", m["id"]);
        if (eM) throw eM;
        afetados++;
      }
    }
    alunos += afetados;

    await supabase.from("plan_price_changes").insert({
      plan_id: item.planId,
      cycle: item.cycle,
      valor_antigo: item.de,
      valor_novo: item.para,
      alunos_afetados: afetados,
      aplicou_aos_alunos: deps.aplicarAosAlunos,
      changed_by: deps.usuarioId,
    });
  }
  return { planos: itens.length, alunos };
}
