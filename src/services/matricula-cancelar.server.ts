import type { SupabaseClient } from "@supabase/supabase-js";
import { cancelarCobrancas, type DepsCancelar } from "./cobranca-cancelar.server";

/**
 * Cancelamento de matrícula (administração), para quando o aluno pede para sair, mesmo estando em dia.
 * Para de cobrar de vez: cancela o débito do PIX Automático, tira o cartão guardado, cancela no Asaas as mensalidades que ainda
 * não foram pagas e marca a matrícula como `cancelada` (o gerador só trabalha com `ativa`). O que já foi PAGO nunca é tocado.
 *
 * Cobranças já VENCIDAS são decididas na hora: `manter` (continuam devidas, o padrão) ou `liquidar` (perdoa e cancela).
 * Cobrança de produto (uniforme, etc.) nunca é cancelada aqui. Se algo falhar no Asaas, a matrícula NÃO é cancelada (nada pela
 * metade): o que já foi cancelado fica, o resto continua intacto e a administração tenta de novo.
 */

export type DestinoVencidas = "liquidar" | "manter";

export interface DepsCancelarMatricula extends DepsCancelar {
  asaas: DepsCancelar["asaas"] & { cancelPixAutomaticAuthorization: (id: string) => Promise<unknown> };
}

type Linha = Record<string, any>;

export interface ResultadoCancelamento {
  canceladas: number;
  valor: number;
  mantidas: number;
  statusAluno: "inativo" | "mantido";
}

export async function cancelarMatricula(
  e: { enrollmentId: string; motivo?: string | null; vencidas: DestinoVencidas; usuarioId: string },
  deps: DepsCancelarMatricula,
): Promise<ResultadoCancelamento> {
  const { supabase, asaas, hoje } = deps;
  const { data: m, error } = await supabase
    .from("enrollments")
    .select("id, student_id, status, pix_automatic_authorization_id, cartao_id")
    .eq("id", e.enrollmentId)
    .maybeSingle();
  if (error || !m) throw new Error("Matrícula não encontrada.");
  if (m.status === "cancelada" || m.status === "encerrada") throw new Error("Esta matrícula já está cancelada.");

  const { data: abertas, error: eAb } = await supabase
    .from("charges")
    .select("id, due_date")
    .eq("enrollment_id", e.enrollmentId)
    .is("product_id", null)
    .in("status", ["pendente", "vencido"])
    .order("due_date", { ascending: true });
  if (eAb) throw eAb;
  const lista = (abertas ?? []) as Linha[];
  const aCancelar = lista.filter((c) => e.vencidas === "liquidar" || c["due_date"] >= hoje);
  const mantidas = lista.length - aCancelar.length;

  // 1. O débito automático do banco para primeiro: sem isso o banco do aluno continuaria debitando.
  if (m.pix_automatic_authorization_id) {
    try {
      await asaas.cancelPixAutomaticAuthorization(String(m.pix_automatic_authorization_id));
    } catch (err) {
      if (!/Asaas API error: 404/.test(String((err as Error)?.message))) {
        throw new Error("Não consegui cancelar o PIX Automático no Asaas. Nada foi alterado; tente de novo.");
      }
    }
  }

  // 2. Mensalidades ainda não pagas: Asaas primeiro, depois o sistema (a mais antiga a cancelar leva as seguintes juntas).
  let canceladas = 0;
  let valor = 0;
  if (aCancelar.length > 0) {
    const primeira = aCancelar[0]!;
    const r = await cancelarCobrancas(
      { chargeId: String(primeira["id"]), ateAsSeguintes: true, motivo: "Cancelamento da matrícula", usuarioId: e.usuarioId },
      deps,
    );
    canceladas = r.canceladas;
    valor = r.valor;
    if (r.falhas.length > 0) {
      throw new Error(`Cancelei ${r.canceladas} cobrança(s), mas o Asaas recusou uma (${r.falhas[0]}). A matrícula continua ativa: tente de novo.`);
    }
  }

  // 3. Matrícula, cartão e aluno.
  if (m.cartao_id) await supabase.from("cartoes_salvos").update({ status: "removido", motivo_recusa: null }).eq("id", m.cartao_id);
  const { error: eM } = await supabase
    .from("enrollments")
    .update({
      status: "cancelada",
      cartao_id: null,
      ...(m.pix_automatic_authorization_id ? { pix_automatic_authorization_id: null, pix_automatic_status: "cancelada" } : {}),
    })
    .eq("id", e.enrollmentId);
  if (eM) throw eM;
  await supabase
    .from("matricula_travas")
    .update({ destravada_em: new Date().toISOString(), destravada_por: e.usuarioId })
    .eq("enrollment_id", e.enrollmentId)
    .is("destravada_em", null);

  // O aluno só fica inativo se não tiver outra matrícula em andamento.
  const { data: outras } = await supabase
    .from("enrollments")
    .select("id")
    .eq("student_id", m.student_id)
    .neq("id", e.enrollmentId)
    .in("status", ["ativa", "pendente", "suspensa"])
    .limit(1);
  let statusAluno: ResultadoCancelamento["statusAluno"] = "mantido";
  if (!outras || outras.length === 0) {
    const { error: eS } = await supabase.from("students").update({ status: "inativo" }).eq("id", m.student_id);
    if (eS) throw eS;
    statusAluno = "inativo";
  }

  // 4. Histórico (não derruba o cancelamento já feito).
  const { error: eH } = await supabase.from("matricula_cancelamentos").insert({
    enrollment_id: e.enrollmentId,
    student_id: m.student_id,
    cancelado_por: e.usuarioId,
    motivo: e.motivo?.trim() ? e.motivo.trim().slice(0, 300) : null,
    vencidas: e.vencidas,
    cobrancas_canceladas: canceladas,
    valor_cancelado: valor,
  });
  if (eH) console.error("[matricula-cancelar] histórico não gravado:", (eH as { message?: string }).message);

  return { canceladas, valor, mantidas, statusAluno };
}

export interface CancelamentoRegistrado {
  id: string;
  cancelado_em: string;
  motivo: string | null;
  vencidas: string;
  cobrancas_canceladas: number;
  valor_cancelado: number;
}

/** Histórico de cancelamentos do aluno, mais recente primeiro. */
export async function historicoDeCancelamentos(supabase: SupabaseClient, studentId: string): Promise<CancelamentoRegistrado[]> {
  const { data, error } = await supabase
    .from("matricula_cancelamentos")
    .select("id, cancelado_em, motivo, vencidas, cobrancas_canceladas, valor_cancelado")
    .eq("student_id", studentId)
    .order("cancelado_em", { ascending: false })
    .limit(10);
  if (error) throw error;
  return ((data ?? []) as Linha[]).map((r) => ({ ...(r as CancelamentoRegistrado), valor_cancelado: Number(r["valor_cancelado"]) }));
}

export interface ResumoParaCancelar {
  futuras: number;
  vencidas: number;
  /** `null` para quem não é administração: professor vê quantidades, nunca dinheiro. */
  valorFuturas: number | null;
  valorVencidas: number | null;
}

/** O que o cancelamento vai atingir, para a tela mostrar antes de confirmar. Lê pelo servidor (a RLS de `charges` não libera professor). */
export async function resumoParaCancelar(
  supabase: SupabaseClient,
  e: { enrollmentId: string; hoje: string; mostrarValores: boolean },
): Promise<ResumoParaCancelar> {
  const { data, error } = await supabase
    .from("charges")
    .select("amount, due_date, status")
    .eq("enrollment_id", e.enrollmentId)
    .is("product_id", null)
    .in("status", ["pendente", "vencido"]);
  if (error) throw error;
  const lista = ((data ?? []) as Linha[]).map((c) => ({
    valor: Number(c["amount"] ?? 0),
    vencida: c["status"] === "vencido" || String(c["due_date"]) < e.hoje,
  }));
  const soma = (l: typeof lista) => l.reduce((t, c) => t + c.valor, 0);
  const vencidas = lista.filter((c) => c.vencida);
  const futuras = lista.filter((c) => !c.vencida);
  return {
    futuras: futuras.length,
    vencidas: vencidas.length,
    valorFuturas: e.mostrarValores ? soma(futuras) : null,
    valorVencidas: e.mostrarValores ? soma(vencidas) : null,
  };
}
