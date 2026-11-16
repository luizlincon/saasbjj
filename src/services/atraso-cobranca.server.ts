import type { SupabaseClient } from "@supabase/supabase-js";

/**
 * Cobrança em aberto que venceu: marca como vencida, ajusta a situação do aluno e gera o aviso de atraso.
 * UMA regra só, usada pelo webhook do Asaas (PAYMENT_OVERDUE) e pela conciliação periódica.
 *
 * - Só uma cobrança `pendente` vira `vencido`: um aviso fora de ordem nunca desfaz pagamento nem cancelamento.
 * - Matrícula travada (cancelamento pedido pelo aluno): o aluno fica inativo de propósito e não muda aqui.
 */
export async function registrarAtrasoDaCobranca(
  admin: SupabaseClient,
  charge: { id: string; student_id: string | null },
  agora?: Date,
): Promise<void> {
  const { error } = await admin.from("charges").update({ status: "vencido" }).eq("id", charge.id).eq("status", "pendente");
  if (error) throw error;

  if (charge.student_id) {
    const { data: travada } = await admin
      .from("matricula_travas")
      .select("id")
      .eq("student_id", charge.student_id)
      .is("destravada_em", null)
      .limit(1);
    if (!travada || travada.length === 0) {
      const { getStudentFinancialHealth } = await import("@/services/financial-motor.server");
      const health = await getStudentFinancialHealth(charge.student_id);
      await admin
        .from("students")
        .update({ status: health.is_regular ? "ativo" : "inadimplente" })
        .eq("id", charge.student_id);
    }
  }

  // Aviso de atraso na hora; a varredura de 15 min é a rede de segurança se isto falhar (não lança).
  const { gerarAvisosDaCobranca } = await import("@/services/avisos/gerar.server");
  await gerarAvisosDaCobranca(admin, charge.id, agora);
}
