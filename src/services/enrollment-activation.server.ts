import { supabaseAdmin } from "@/integrations/supabase/client.server";

/**
 * Função central de ativação após pagamento.
 * Chamada tanto pelo Webhook do Asaas quanto pelo registro manual de pagamento do Admin.
 */
export async function activateEnrollmentAfterPayment(chargeId: string) {
  const admin: any = supabaseAdmin;

  // 1. Buscar a cobrança e os vínculos
  const { data: charge, error: chargeErr } = await admin
    .from("charges")
    .select("id, student_id, enrollment_id, status, amount")
    .eq("id", chargeId)
    .maybeSingle();

  if (chargeErr) throw chargeErr;
  if (!charge) throw new Error(`Cobrança ${chargeId} não encontrada`);

  // Se já está paga, não faz nada (idempotência)
  if (charge.status === "pago") return;

  // 2. Marcar a cobrança como paga (se ainda não estiver)
  const { error: updateChargeErr } = await admin
    .from("charges")
    .update({
      status: "pago",
      paid_at: new Date().toISOString(),
      paid_amount: charge.amount, // Assume pagamento integral
    })
    .eq("id", chargeId);

  if (updateChargeErr) throw updateChargeErr;

  // 3. Ativar Aluno e Matrícula
  if (charge.student_id) {
    // Ativar aluno se estiver inativo
    const { data: student } = await admin
      .from("students")
      .select("status")
      .eq("id", charge.student_id)
      .single();

    if (student?.status === "inativo") {
      await admin
        .from("students")
        .update({ status: "ativo" })
        .eq("id", charge.student_id);
    }

    // Ativar matrícula
    if (charge.enrollment_id) {
      await admin
        .from("enrollments")
        .update({ status: "ativa" })
        .eq("id", charge.enrollment_id);
    }

    // 4. Provisionamento Automático de Conta (Idempotente)
    try {
      const { provisionAccessForStudent } = await import("@/lib/account-provisioning.server");
      await provisionAccessForStudent(charge.student_id);
    } catch (err) {
      console.error("Account provisioning failed during activation:", err);
      // Não trava a ativação se o provisionamento falhar (pode ser tentado depois)
    }
  }
}
