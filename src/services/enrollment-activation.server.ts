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

  // Boas-vindas (WhatsApp + e-mail) só na primeira cobrança paga da matrícula. Vem logo depois de marcar a cobrança
  // como paga, de propósito: se um passo seguinte falhar, o reenvio do Asaas já encontra "pago" e sai cedo, e a
  // mensagem se perderia. Nunca falha a ativação.
  const { avisarMatriculaConfirmadaSemFalhar } = await import(
    "@/services/avisos/matricula-confirmada.server"
  );
  await avisarMatriculaConfirmadaSemFalhar(admin, chargeId);

  // 3. Atualizar Status Baseado no Motor Financeiro
  if (charge.student_id) {
    const { getStudentFinancialHealth } = await import("@/services/financial-motor.server");
    const health = await getStudentFinancialHealth(charge.student_id);

    // Ativar Aluno e Matrícula se o motor indicar que está regular agora
    // OU se for a primeira ativação (status 'aguardando_pagamento')
    const { data: student } = await admin
      .from("students")
      .select("status")
      .eq("id", charge.student_id)
      .single();

    const newStatus = health.is_regular ? "ativo" : "inadimplente";

    if (student?.status !== newStatus) {
      await admin
        .from("students")
        .update({ status: newStatus })
        .eq("id", charge.student_id);
    }

    // Ativar matrícula se houver uma vinculada e for elegível
    if (charge.enrollment_id) {
      const { data: enrollment } = await admin
        .from("enrollments")
        .select("status")
        .eq("id", charge.enrollment_id)
        .single();

      const newEnrollmentStatus = health.is_regular ? "ativa" : "inadimplente";
      
      if (enrollment?.status !== newEnrollmentStatus && enrollment?.status !== "cancelada") {
        await admin
          .from("enrollments")
          .update({ status: newEnrollmentStatus })
          .eq("id", charge.enrollment_id);
      }
    }

    // 4. Provisionamento Automático de Conta (Idempotente)
    try {
      const { provisionAccessForStudent } = await import("@/lib/account-provisioning.server");
      await provisionAccessForStudent(charge.student_id);
    } catch (err) {
      console.error("Account provisioning failed during activation:", err);
    }
  }
}
