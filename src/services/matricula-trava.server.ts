import type { SupabaseClient } from "@supabase/supabase-js";
import { proximoVencimentoApos } from "@/lib/mensalidades";
import {
  COLUNAS_MATRICULA,
  criarCobrancaDaMatricula,
  type AsaasMensalidades,
} from "@/services/mensalidades/gerar.server";

/**
 * Travar matrícula = pausa de verdade: cancela as cobranças que ainda não venceram (no Asaas também), deixa a matrícula
 * `suspensa` e o aluno `inativo`, e guarda quando começou, para o CRM de reativação contar os dias parado.
 * O que fazer com as cobranças JÁ VENCIDAS é decidido na hora: `liquidar` (cancela, o aluno não deve mais) ou `manter`
 * (continuam devidas, para cobrar o cliente).
 */

export type DestinoVencidas = "liquidar" | "manter";

export interface DepsTrava {
  supabase: SupabaseClient;
  asaas: Pick<AsaasMensalidades, "deletePayment">;
  /** Hoje em Brasília, `YYYY-MM-DD`. */
  hoje: string;
}

type Linha = Record<string, any>;

export async function travarMatricula(
  e: { enrollmentId: string; motivo?: string | null; vencidas: DestinoVencidas; usuarioId: string },
  deps: DepsTrava,
): Promise<{ canceladas: number; mantidas: number }> {
  const { supabase, asaas, hoje } = deps;
  const { data: m, error } = await supabase
    .from("enrollments")
    .select("id, student_id, status")
    .eq("id", e.enrollmentId)
    .maybeSingle();
  if (error || !m) throw new Error("Matrícula não encontrada.");
  if (m.status === "suspensa") throw new Error("Esta matrícula já está travada.");
  if (m.status !== "ativa" && m.status !== "pendente") {
    throw new Error("Só dá para travar uma matrícula ativa.");
  }

  const { data: abertas, error: eAb } = await supabase
    .from("charges")
    .select("id, due_date, asaas_payment_id")
    .eq("enrollment_id", e.enrollmentId)
    .is("product_id", null)
    .in("status", ["pendente", "vencido"]);
  if (eAb) throw eAb;

  const lista = (abertas ?? []) as Linha[];
  const aCancelar = lista.filter((c) => c["due_date"] >= hoje || e.vencidas === "liquidar");
  const mantidas = lista.length - aCancelar.length;

  // Primeiro a trava (índice único: duas travas ao mesmo tempo não passam), depois o cancelamento.
  const { error: eTrava } = await supabase.from("matricula_travas").insert({
    enrollment_id: e.enrollmentId,
    student_id: m.student_id,
    travada_por: e.usuarioId,
    motivo: e.motivo?.trim() || null,
    vencidas: e.vencidas,
  });
  if (eTrava) {
    if ((eTrava as { code?: string }).code === "23505") throw new Error("Esta matrícula já está travada.");
    throw eTrava;
  }

  try {
    for (const c of aCancelar) {
      if (c["asaas_payment_id"]) await asaas.deletePayment(String(c["asaas_payment_id"]));
      const { error: eC } = await supabase
        .from("charges")
        .update({ status: "cancelado", cancelada_por_trava: true })
        .eq("id", c["id"]);
      if (eC) throw eC;
    }
  } catch (err) {
    // Desfaz a trava para não deixar o aluno meio travado com cobranças ainda ativas no Asaas.
    await supabase.from("matricula_travas").delete().eq("enrollment_id", e.enrollmentId).is("destravada_em", null);
    throw new Error(`Não foi possível cancelar as cobranças: ${err instanceof Error ? err.message : "erro"}`);
  }

  const { error: eM } = await supabase.from("enrollments").update({ status: "suspensa" }).eq("id", e.enrollmentId);
  if (eM) throw eM;
  const { error: eS } = await supabase.from("students").update({ status: "inativo" }).eq("id", m.student_id);
  if (eS) throw eS;

  return { canceladas: aCancelar.length, mantidas };
}

export async function destravarMatricula(
  e: { enrollmentId: string; usuarioId: string },
  deps: DepsTrava & {
    asaas: AsaasMensalidades;
    /** Reavalia a situação financeira do aluno (aluno com dívida volta como inadimplente, não como ativo). */
    saude: (studentId: string) => Promise<{ is_regular: boolean }>;
    /** `false` = academia sem Asaas: destrava sem criar cobrança (o gerador também não roda para ela). */
    cobrar?: boolean | undefined;
  },
): Promise<{ proximoVencimento: string | null; statusAluno: "ativo" | "inadimplente" }> {
  const { supabase, hoje } = deps;
  const { data: trava, error } = await supabase
    .from("matricula_travas")
    .select("id")
    .eq("enrollment_id", e.enrollmentId)
    .is("destravada_em", null)
    .maybeSingle();
  if (error) throw error;
  if (!trava) throw new Error("Esta matrícula não está travada.");

  const { data: m, error: eM } = await supabase
    .from("enrollments")
    .select(COLUNAS_MATRICULA)
    .eq("id", e.enrollmentId)
    .maybeSingle();
  if (eM || !m) throw new Error("Matrícula não encontrada.");
  const mat = m as unknown as Linha;

  // Primeiro a cobrança (se falhar, a matrícula continua travada e nada mudou); depois destrava.
  // Volta a cobrar do próximo vencimento em diante; o gerador continua daí.
  const vencimento = proximoVencimentoApos(hoje, Number(mat["due_day"]));
  let proximoVencimento: string | null = null;
  const { data: existente } = await supabase
    .from("charges")
    .select("id")
    .eq("enrollment_id", e.enrollmentId)
    .eq("due_date", vencimento)
    .is("product_id", null)
    .neq("status", "cancelado")
    .limit(1);
  if (deps.cobrar !== false && (!existente || existente.length === 0)) {
    await criarCobrancaDaMatricula(deps, mat, vencimento);
    proximoVencimento = vencimento;
  }

  await supabase
    .from("matricula_travas")
    .update({ destravada_em: new Date().toISOString(), destravada_por: e.usuarioId })
    .eq("id", trava.id);
  const { error: eUp } = await supabase.from("enrollments").update({ status: "ativa" }).eq("id", e.enrollmentId);
  if (eUp) throw eUp;

  const saude = await deps.saude(String(mat["student_id"]));
  const statusAluno = saude.is_regular ? "ativo" : "inadimplente";
  await supabase.from("students").update({ status: statusAluno }).eq("id", mat["student_id"]);
  return { proximoVencimento, statusAluno };
}
