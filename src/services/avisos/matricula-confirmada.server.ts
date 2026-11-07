import type { SupabaseClient } from "@supabase/supabase-js";
import { enfileirarAvisoAoAluno } from "./enfileirar.server";

/**
 * Boas-vindas depois do primeiro pagamento da matrícula (WhatsApp + e-mail): confirma a matrícula, diz como
 * entrar no portal e o próximo passo (biometria na recepção). Um aviso por MATRÍCULA: a chave de idempotência é o
 * id da matrícula, e cobranças seguintes (mensalidades) não disparam de novo.
 */

export async function avisarMatriculaConfirmada(
  supabase: SupabaseClient,
  chargeId: string,
  opcoes: { portal?: string | undefined; agora?: Date | undefined } = {},
): Promise<{ criados: number }> {
  const { data: cobranca, error } = await supabase
    .from("charges")
    .select("student_id, enrollment_id")
    .eq("id", chargeId)
    .maybeSingle();
  if (error) throw error;
  const c = cobranca as { student_id: string | null; enrollment_id: string | null } | null;
  if (!c?.student_id || !c.enrollment_id) return { criados: 0 };

  // É a primeira cobrança paga desta matrícula? (A que acabou de ser paga já está como `pago`, então a excluímos.)
  const { data: outrasPagas, error: erroPagas } = await supabase
    .from("charges")
    .select("id")
    .eq("enrollment_id", c.enrollment_id)
    .eq("status", "pago")
    .neq("id", chargeId)
    .limit(1);
  if (erroPagas) throw erroPagas;
  if ((outrasPagas ?? []).length > 0) return { criados: 0 };

  const { data: matricula } = await supabase
    .from("enrollments")
    .select("plan:plans(name)")
    .eq("id", c.enrollment_id)
    .maybeSingle();
  const plano = (matricula as { plan?: { name?: string } | null } | null)?.plan?.name ?? "";

  return enfileirarAvisoAoAluno({
    supabase,
    studentId: c.student_id,
    tipo: "matricula_confirmada",
    evento: c.enrollment_id,
    variaveis: { plano, portal: opcoes.portal || "o portal da academia" },
    agora: opcoes.agora,
  });
}

/**
 * Versão para a ativação pós-pagamento: nunca lança. Falha ao avisar não pode desfazer nem travar a ativação da
 * matrícula (o webhook do Asaas seria reenviado a cada erro).
 */
export async function avisarMatriculaConfirmadaSemFalhar(
  supabase: SupabaseClient,
  chargeId: string,
): Promise<void> {
  try {
    await avisarMatriculaConfirmada(supabase, chargeId, { portal: process.env["PUBLIC_SITE_URL"] });
  } catch (erro) {
    console.error("[avisos] falha ao enfileirar a boas-vindas da matrícula:", erro);
  }
}
