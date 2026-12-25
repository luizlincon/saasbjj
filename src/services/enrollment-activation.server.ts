import { supabaseAdmin } from "@/integrations/supabase/client.server";

/**
 * Função central de ativação após pagamento.
 * Chamada tanto pelo Webhook do Asaas quanto pelo registro manual de pagamento do Admin.
 */
export async function activateEnrollmentAfterPayment(chargeId: string, opcoes: { grupoId?: string } = {}) {
  const admin: any = supabaseAdmin;

  // 1. Buscar a cobrança e os vínculos
  const { data: charge, error: chargeErr } = await admin
    .from("charges")
    .select("id, student_id, enrollment_id, status, amount")
    .eq("id", chargeId)
    .maybeSingle();

  if (chargeErr) throw chargeErr;
  if (!charge) throw new Error(`Cobrança ${chargeId} não encontrada`);

  // Cobrança estornada nunca volta a "paga" por um aviso atrasado ou reenviado de recebimento: o dinheiro foi devolvido.
  if (charge.status === "estornado") {
    console.warn("[ativacao] cobrança estornada ignorada (aviso de pagamento fora de ordem):", chargeId);
    return;
  }

  // 2. Marcar a cobrança como paga e enfileirar as boas-vindas, uma única vez.
  // Se a cobrança JÁ estava paga (reenvio do Asaas), pula só este passo: os passos 3 e 4 abaixo são idempotentes e
  // PRECISAM rodar de novo. Antes, o código saía aqui e, se a ativação tivesse falhado na 1ª vez, o aluno ficava
  // preso como inadimplente para sempre.
  if (charge.status !== "pago") {
    const { error: updateChargeErr } = await admin
      .from("charges")
      .update({
        status: "pago",
        paid_at: new Date().toISOString(),
        paid_amount: charge.amount, // Assume pagamento integral
      })
      .eq("id", chargeId);

    if (updateChargeErr) throw updateChargeErr;

    // Paga sozinha: se estava num PIX único aberto, esse PIX deixa de valer (o valor não bateria mais). Nunca falha a ativação.
    try {
      const { cancelarGruposAbertosDaCobranca } = await import("./pagamento-agrupado.server");
      const { AsaasClient } = await import("@/lib/payments/asaas.server");
      await cancelarGruposAbertosDaCobranca(admin, AsaasClient as never, chargeId, opcoes.grupoId);
    } catch (e) {
      console.error("[agrupado] não consegui cancelar o PIX único da cobrança", chargeId, e);
    }

    // Boas-vindas (WhatsApp + e-mail) e aviso ao dono só na primeira cobrança paga de uma matrícula nova (o cadastro em
    // massa fica de fora). Vem logo depois de marcar a cobrança como paga. Nunca falha a ativação.
    const { avisarMatriculaConfirmadaSemFalhar } = await import(
      "@/services/avisos/matricula-confirmada.server"
    );
    const { avisoDoDonoDoAmbiente } = await import("@/services/loja-aviso.server");
    const { avisoDoDonoComChave } = await import("@/services/avisos/chaves.server");
    await avisarMatriculaConfirmadaSemFalhar(admin, chargeId, avisoDoDonoComChave(admin, "matricula_dono", avisoDoDonoDoAmbiente()));

    // Virou aluno: o lead do cadastro some das Oportunidades, e quem fez aula experimental não recebe mais o "venha se matricular".
    try {
      if (charge.enrollment_id) {
        const { converterLeadsDaMatricula } = await import("./leads.server");
        await converterLeadsDaMatricula(admin, charge.enrollment_id);
      }
      if (charge.student_id) {
        const { marcarMatriculouPorTelefones } = await import("./experimental.server");
        const { data: a } = await admin.from("students").select("phone, guardian_students(guardians(phone))").eq("id", charge.student_id).maybeSingle();
        const telefones = [a?.phone, ...((a?.guardian_students ?? []) as Array<{ guardians: { phone: string | null } | null }>).map((g) => g.guardians?.phone)];
        await marcarMatriculouPorTelefones(admin, telefones);
      }
    } catch (e) {
      console.error("[leads] não consegui fechar os leads da matrícula", chargeId, e);
    }
  }

  // Afiliados: se esta cobrança é a 1ª mensalidade de uma matrícula indicada, libera a comissão. Fora do bloco acima de propósito:
  // é idempotente e precisa rodar também no reenvio do aviso de pagamento. Nunca falha a ativação.
  {
    const { liberarComissaoSemFalhar } = await import("@/services/afiliados.server");
    await liberarComissaoSemFalhar(admin, chargeId);
  }

  // Tráfego pago: 1ª mensalidade de matrícula que veio de anúncio vira "Purchase" no Meta (uma vez por matrícula; idempotente, por isso
  // também fica fora do bloco acima). Nunca falha a ativação.
  {
    const { enviarCompraSemFalhar } = await import("@/services/meta-capi.server");
    const { PREFIXO_TAXA_MATRICULA } = await import("@/lib/billing");
    await enviarCompraSemFalhar(admin, chargeId, PREFIXO_TAXA_MATRICULA);
  }

  // Matrícula travada: quitar uma dívida antiga não reativa o aluno (só destravar reativa).
  if (charge.student_id) {
    const { data: travada } = await admin
      .from("matricula_travas")
      .select("id")
      .eq("student_id", charge.student_id)
      .is("destravada_em", null)
      .limit(1);
    if (travada && travada.length > 0) return;
  }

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
      // Ativação por pagamento também ocupa vaga. Quem já ocupava (inativo com matrícula pendente, ou
      // inadimplente) não conta de novo. Sem vaga: a cobrança fica paga, mas o aluno NÃO ativa até a academia
      // fazer upgrade — e o webhook não entra em retry infinito por isso.
      const { conferirVagaDeAluno } = await import("@/services/saas-assinatura.server");
      const vaga = await conferirVagaDeAluno(undefined, undefined, { excluirStudentId: charge.student_id });
      if (!vaga.ok && vaga.motivo === "limite") {
        console.error("[ativacao] pagamento recebido mas sem vaga no plano; aluno não ativado:", charge.student_id, vaga.mensagem);
        return;
      }
      const { error: eAluno } = await admin
        .from("students")
        .update({ status: newStatus })
        .eq("id", charge.student_id);
      if (eAluno) throw eAluno;
    }

    // Ativar matrícula se houver uma vinculada e for elegível
    if (charge.enrollment_id) {
      const { data: enrollment } = await admin
        .from("enrollments")
        .select("status")
        .eq("id", charge.enrollment_id)
        .single();

      // O enum `enrollment_status` (pendente|ativa|suspensa|cancelada|encerrada) não tem `inadimplente`:
      // a inadimplência vive em `students.status`. A matrícula só muda para `ativa`.
      if (health.is_regular && enrollment?.status === "pendente") {
        const { error: eErr } = await admin
          .from("enrollments")
          .update({ status: "ativa" })
          .eq("id", charge.enrollment_id);
        if (eErr) throw eErr;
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
