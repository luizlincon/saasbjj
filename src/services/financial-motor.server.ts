import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { brtParts } from "@/lib/brt";

export type FinancialStatus = "regular" | "late" | "blocked" | "expired";

export interface FinancialHealth {
  is_regular: boolean;
  can_access: boolean;
  can_use_biometrics: boolean;
  status_summary: FinancialStatus;
  total_overdue: number;
  next_due_date: string | null;
  active_enrollment_id: string | null;
  overdue_charges_count: number;
}

/**
 * Motor Financeiro Central - Progressive BJJ / Checkmat
 * Fonte única de verdade para a situação financeira do aluno.
 * Executado estritamente server-side.
 */
export async function getStudentFinancialHealth(
  studentId: string,
  /** Instante da avaliação. Em reenvio atrasado da fila da VPS vale o momento original da presença. */
  agora: Date = new Date(),
): Promise<FinancialHealth> {
  const admin = supabaseAdmin;

  // 1. Buscar Aluno e Enrollments
  const { data: student, error: studentErr } = await admin
    .from("students")
    .select(`
      id,
      status,
      enrollments (
        id,
        status,
        start_date,
        end_date
      )
    `)
    .eq("id", studentId)
    .single();

  if (studentErr || !student) {
    throw new Error(`Aluno ${studentId} não encontrado.`);
  }

  const enrollments = student.enrollments as any[] || [];
  
  // Localizar a matrícula relevante: 'ativa' primeiro, depois 'pendente' (recém-criada, aguardando o 1º pagamento).
  // O enum real de `enrollments.status` é pendente|ativa|suspensa|cancelada|encerrada. Os valores antigos
  // 'inadimplente' e 'aguardando_pagamento' não existem no banco: com eles, quem acabava de pagar nunca era
  // considerado regular e a matrícula não ativava.
  const activeEnrollment =
    enrollments.find(e => e.status === "ativa") || enrollments.find(e => e.status === "pendente");

  if (!activeEnrollment) {
    return {
      is_regular: false,
      can_access: false,
      can_use_biometrics: false,
      status_summary: "blocked",
      total_overdue: 0,
      next_due_date: null,
      active_enrollment_id: null,
      overdue_charges_count: 0
    };
  }

  // 2. Analisar Validade Contratual
  // Hoje em Brasília: em UTC, depois das 21h a data já é a de amanhã e a cobrança que vence hoje viraria "vencida".
  const todayStr = brtParts(agora).todayISO;
  
  const isExpired = activeEnrollment.end_date && activeEnrollment.end_date < todayStr;
  const isCancelled = activeEnrollment.status === "cancelada";

  if (isCancelled || isExpired) {
    return {
      is_regular: false,
      can_access: false,
      can_use_biometrics: false,
      status_summary: isExpired ? "expired" : "blocked",
      total_overdue: 0,
      next_due_date: null,
      active_enrollment_id: activeEnrollment.id,
      overdue_charges_count: 0
    };
  }

  // 3. Analisar Charges vinculadas à enrollment ativa
  const { data: charges, error: chargesErr } = await admin
    .from("charges")
    .select("id, status, due_date, amount, asaas_payment_id")
    .eq("enrollment_id", activeEnrollment.id);

  if (chargesErr) throw chargesErr;

  const validCharges = charges || [];

  // Matrícula 'pendente' só é regular depois de pelo menos uma cobrança paga (senão qualquer cadastro sem pagar
  // apareceria como regular, pois ainda não há cobrança vencida).
  if (activeEnrollment.status === "pendente" && !validCharges.some(c => c.status === "pago")) {
    return {
      is_regular: false,
      can_access: false,
      can_use_biometrics: false,
      status_summary: "blocked",
      total_overdue: 0,
      next_due_date: validCharges.filter(c => c.status === "pendente").map(c => c.due_date).sort()[0] ?? null,
      active_enrollment_id: activeEnrollment.id,
      overdue_charges_count: 0
    };
  }

  // Regra de Cobrança Vencida:
  // status = 'vencido' OU (status = 'pendente' E due_date < hoje)
  const overdueCharges = validCharges.filter(c => {
    const isOverdueStatus = c.status === "vencido";
    const isPendingAndPastDue = c.status === "pendente" && c.due_date < todayStr;
    return isOverdueStatus || isPendingAndPastDue;
  });

  const totalOverdue = overdueCharges.reduce((acc, c) => acc + Number(c.amount || 0), 0);
  const overdueCount = overdueCharges.length;
  
  // Próxima cobrança (pendente e futura)
  const futureCharges = validCharges
    .filter(c => c.status === "pendente" && c.due_date >= todayStr)
    .sort((a, b) => a.due_date.localeCompare(b.due_date));
  
  const nextDueDate = futureCharges[0]?.due_date || null;

  // 4. Determinar Resultado
  const hasOverdue = overdueCount > 0;
  
  // No momento, inadimplente PODE usar biometria (conforme Auditoria 3A)
  // Mas centralizamos aqui a decisão.
  const canAccess = !hasOverdue && !isExpired && !isCancelled;
  const canUseBiometrics = (!isExpired && !isCancelled); // Inadimplente ainda pode tentar biometria por enquanto

  return {
    is_regular: !hasOverdue,
    can_access: canAccess,
    can_use_biometrics: canUseBiometrics,
    status_summary: hasOverdue ? "late" : "regular",
    total_overdue: totalOverdue,
    next_due_date: nextDueDate,
    active_enrollment_id: activeEnrollment.id,
    overdue_charges_count: overdueCount
  };
}
