// Server-only: persistência da matrícula pública (sem sessão).
// Toda escrita usa o cliente de serviço; o navegador nunca cria alunos/cobranças.
import { normalizeName } from "@/lib/name-utils";

export async function upsertStudentAdmin(
  admin: any,
  input: {
    full_name: string;
    birth_date: string;
    cpf: string | null;
    phone: string | null;
    email: string | null;
    is_minor: boolean;
    people_id: string;
  },
  deps: { exigirVaga?: (studentId: string | null) => Promise<void> } = {},
): Promise<string> {
  const exigirVaga = deps.exigirVaga ?? (async (studentId: string | null) => {
    await (await import("@/services/saas-assinatura.server")).exigirVagaDeAlunoPublica(undefined, undefined, studentId ? { excluirStudentId: studentId } : {});
  });
  const full_name = normalizeName(input.full_name);
  const cpf = input.cpf ? input.cpf.replace(/\D/g, "") : null;

  // 1) Localizar por people_id (único e obrigatório)
  const { data: byPerson } = await admin
    .from("students")
    .select("id, status, phone, email, cpf")
    .eq("people_id", input.people_id)
    .maybeSingle();

  if (byPerson) {
    if (byPerson.status === "ativo") return byPerson.id as string;
    // Aluno que volta (inativo/cancelado) também ocupa vaga: conferir antes de reaproveitar o cadastro.
    await exigirVaga(byPerson.id as string);
    // Matrícula pública reaproveitando um cadastro que já existe: NÃO troca o nome nem apaga o contato que já está lá.
    // Só completa o que está vazio (corrigir nome ou contato é com a equipe).
    const vazio = (v: unknown) => v === null || v === undefined || String(v).trim() === "";
    const completar: Record<string, unknown> = {};
    if (vazio(byPerson.phone) && input.phone) completar["phone"] = input.phone;
    if (vazio(byPerson.email) && input.email) completar["email"] = input.email;
    if (vazio(byPerson.cpf) && cpf) completar["cpf"] = cpf;
    if (Object.keys(completar).length) await admin.from("students").update(completar).eq("id", byPerson.id);
    return byPerson.id as string;
  }

  // SaaS: limite de alunos do plano e conta suspensa (mensagem neutra: quem se matricula não é o dono da academia).
  await exigirVaga(null);

  const { data, error } = await admin
    .from("students")
    .insert({
      full_name,
      birth_date: input.birth_date,
      cpf,
      phone: input.phone,
      email: input.email,
      is_minor: input.is_minor,
      status: "inativo",
      people_id: input.people_id,
    })
    .select("id")
    .single();

  if (error) throw error;
  return data.id as string;
}

export async function upsertGuardianAdmin(
  admin: any,
  input: { full_name: string; cpf: string; phone: string; email: string | null; people_id: string },
): Promise<string> {
  const full_name = normalizeName(input.full_name);
  const cpf = input.cpf.replace(/\D/g, "");

  const { data: byPerson } = await admin
    .from("guardians")
    .select("id, phone, email")
    .eq("people_id", input.people_id)
    .maybeSingle();

  if (byPerson) {
    // Responsável que já existe: não troca o nome nem apaga o contato; só completa o que está vazio.
    const vazio = (v: unknown) => v === null || v === undefined || String(v).trim() === "";
    const completar: Record<string, unknown> = {};
    if (vazio(byPerson.phone) && input.phone) completar["phone"] = input.phone;
    if (vazio(byPerson.email) && input.email) completar["email"] = input.email;
    if (Object.keys(completar).length) await admin.from("guardians").update(completar).eq("id", byPerson.id);
    return byPerson.id as string;
  }

  const { data, error } = await admin
    .from("guardians")
    .insert({ full_name, cpf, phone: input.phone, email: input.email, people_id: input.people_id })
    .select("id")
    .single();

  if (error) throw error;
  return data.id as string;
}

/** Matrícula pendente + cobrança + turmas + aceite do contrato. */
export async function persistEnrollmentAdmin(
  admin: any,
  input: {
    studentId: string;
    guardianId?: string | undefined;
    planId: string;
    cycle: "mensal" | "semestral" | "anual";
    dueDay: number;
    startDate: string;
    firstDue: string;
    /** Vencimento da 1ª cobrança quando difere da 1ª mensalidade (só taxa de matrícula, paga hoje). */
    chargeDue?: string | undefined;
    monthlyAmount: number;
    signupFee: number;
    totalFirstPayment: number;
    classIds: string[];
    description: string;
    payment: {
      id: string | null;
      invoiceUrl: string | null;
      pixQrCode: string | null;
      pixCopyPaste: string | null;
      method: "pix" | "cartao_credito";
    };
    contract?: { id: string; acceptedName: string; userAgent?: string | null; ip?: string | null } | undefined;
    /** Pix Automático: a matrícula guarda a autorização (a cobrança do 1º pagamento nasce sem id de pagamento). */
    pixAutomaticAuthorizationId?: string | undefined;
    /** Cartão salvo (token no Asaas): as mensalidades seguintes são cobradas nele automaticamente. */
    cartaoId?: string | undefined;
  },
): Promise<{ enrollmentId: string; chargeId: string }> {
  const { data: existing } = await admin
    .from("enrollments")
    .select("id")
    .eq("student_id", input.studentId)
    .eq("status", "pendente")
    .maybeSingle();

  const payload = {
    student_id: input.studentId,
    plan_id: input.planId,
    cycle: input.cycle,
    due_day: input.dueDay,
    start_date: input.startDate,
    first_due_date: input.firstDue,
    monthly_amount: input.monthlyAmount,
    signup_fee: input.signupFee,
    payment_method: input.payment.method,
    ...(input.guardianId ? { payer_guardian_id: input.guardianId } : {}),
    ...(input.cartaoId ? { cartao_id: input.cartaoId } : {}),
    ...(input.pixAutomaticAuthorizationId
      ? { pix_automatic_authorization_id: input.pixAutomaticAuthorizationId, pix_automatic_status: "aguardando" }
      : {}),
  };

  let enrollmentId: string;
  if (existing) {
    const { error } = await admin.from("enrollments").update(payload).eq("id", existing.id);
    if (error) throw error;
    enrollmentId = existing.id as string;
  } else {
    const { data, error } = await admin
      .from("enrollments")
      .insert({ ...payload, status: "pendente" })
      .select("id")
      .single();
    if (error) throw error;
    enrollmentId = data.id as string;
  }

  const chargePayload = {
    student_id: input.studentId,
    enrollment_id: enrollmentId,
    amount: input.totalFirstPayment,
    due_date: input.chargeDue ?? input.firstDue,
    status: "pendente",
    description: input.description,
    payment_method: input.payment.method,
    asaas_payment_id: input.payment.id,
    invoice_url: input.payment.invoiceUrl,
    pix_qr_code: input.payment.pixQrCode,
    pix_copy_paste: input.payment.pixCopyPaste,
  };

  let chargeId: string;
  // Pix Automático: o 1º pagamento ainda não tem id no Asaas; uma nova tentativa reaproveita a cobrança pendente sem id.
  let existingCharge: { id: string } | null = null;
  if (input.payment.id) {
    ({ data: existingCharge } = await admin.from("charges").select("id").eq("asaas_payment_id", input.payment.id).maybeSingle());
  } else if (input.pixAutomaticAuthorizationId) {
    const { data: pend } = await admin
      .from("charges")
      .select("id")
      .eq("enrollment_id", enrollmentId)
      .eq("status", "pendente")
      .is("asaas_payment_id", null)
      .limit(1);
    existingCharge = pend?.[0] ?? null;
  }

  if (existingCharge) {
    await admin.from("charges").update(chargePayload).eq("id", existingCharge.id);
    chargeId = existingCharge.id as string;
  } else {
    const { data, error } = await admin.from("charges").insert(chargePayload).select("id").single();
    if (error) throw error;
    chargeId = data.id as string;
  }

  if (input.classIds.length) {
    await admin.from("class_enrollments").delete().eq("student_id", input.studentId);
    await admin
      .from("class_enrollments")
      .insert(input.classIds.map((class_id) => ({ class_id, student_id: input.studentId })));
  }

  if (input.contract) {
    const { data: acc } = await admin
      .from("contract_acceptances")
      .select("id")
      .eq("contract_id", input.contract.id)
      .eq("student_id", input.studentId)
      .maybeSingle();
    if (!acc) {
      await admin.from("contract_acceptances").insert({
        contract_id: input.contract.id,
        student_id: input.studentId,
        enrollment_id: enrollmentId,
        accepted_name: normalizeName(input.contract.acceptedName),
        ip_address: input.contract.ip ?? null,
        user_agent: input.contract.userAgent ?? null,
      });
    }
  }

  return { enrollmentId, chargeId };
}
