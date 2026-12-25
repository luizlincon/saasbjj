import { randomInt } from "node:crypto";
import { gerarSenhaTemporaria } from "@/lib/acesso-aluno";
import { academiaDoContexto } from "@/lib/tenant.server";
// Server-only: criação automática de acesso após confirmação de pagamento.
// P0: senha inicial ALEATÓRIA forte, nunca o CPF, e nunca entregue/logada. A pessoa entra pelo link de
// recuperação enviado ao WhatsApp do cadastro (canal já existente, vale 1h); sem WhatsApp, usa
// "Esqueci minha senha" ou a administração gera uma provisória na ficha. must_change_password imposto no servidor.

type ProvisionResult = {
  status: "criado" | "existente" | "conflito" | "erro" | "sem_email" | "sem_cpf";
  userId?: string;
  message?: string;
};

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

async function upsertLog(
  admin: any,
  payload: Record<string, unknown>,
  peopleId: string | null,
) {
  if (peopleId) {
    const { data: existing } = await admin
      .from("account_provisioning")
      .select("id, attempts")
      .eq("people_id", peopleId)
      .maybeSingle();
    if (existing) {
      await admin
        .from("account_provisioning")
        .update({ ...payload, attempts: (existing.attempts ?? 0) + 1 })
        .eq("id", existing.id);
      return;
    }
  }
  await admin.from("account_provisioning").insert({ ...payload, people_id: peopleId, attempts: 1 });
}

/**
 * Garante acesso à plataforma para o pagador/aluno.
 * Idempotente: nunca cria uma segunda conta para a mesma identidade.
 */
export async function provisionAccessForStudent(studentId: string): Promise<ProvisionResult> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const admin: any = supabaseAdmin;

  const { data: student } = await admin
    .from("students")
    .select("id, full_name, email, cpf, is_minor, user_id, people_id")
    .eq("id", studentId)
    .maybeSingle();

  if (!student) return { status: "erro", message: "Aluno não encontrado" };

  // Pagador: responsável (kids) ou o próprio aluno (adulto)
  let holder: { full_name: string; email: string | null; cpf: string | null; user_id: string | null; people_id: string | null } = {
    full_name: student.full_name,
    email: student.email,
    cpf: student.cpf,
    user_id: student.user_id,
    people_id: student.people_id,
  };

  if (student.is_minor) {
    const { data: link } = await admin
      .from("guardian_students")
      .select("guardians(full_name, email, cpf, user_id, people_id)")
      .eq("student_id", studentId)
      .eq("is_payer", true)
      .maybeSingle();
    const g = link?.guardians;
    if (g) holder = { full_name: g.full_name, email: g.email, cpf: g.cpf, user_id: g.user_id, people_id: g.people_id };
  }

  // Já possui acesso?
  if (holder.user_id) return { status: "existente", userId: holder.user_id };
  if (holder.people_id) {
    const { data: person } = await admin.from("people").select("user_id").eq("id", holder.people_id).maybeSingle();
    if (person?.user_id) {
      await linkRoles(admin, studentId, holder.people_id, person.user_id, student.is_minor);
      return { status: "existente", userId: person.user_id };
    }
  }

  const email = (holder.email ?? "").trim().toLowerCase();

  if (!email || !EMAIL_RE.test(email)) {
    await upsertLog(admin, { student_id: studentId, email: email || "(sem e-mail)", status: "erro", error_message: "E-mail ausente ou inválido" }, holder.people_id);
    return { status: "sem_email" };
  }

  const { data: created, error } = await admin.auth.admin.createUser({
    email,
    password: gerarSenhaTemporaria((n) => randomInt(n), 16),
    email_confirm: true,
    app_metadata: { academia_id: academiaDoContexto() ?? undefined }, // só o servidor escreve app_metadata: define a academia do novo usuário
    user_metadata: { full_name: holder.full_name, phone: null },
  });

  if (error) {
    const conflict = /already|registered|exists/i.test(error.message ?? "");
    await upsertLog(
      admin,
      { student_id: studentId, email, status: conflict ? "conflito" : "erro", error_message: error.message },
      holder.people_id,
    );
    return { status: conflict ? "conflito" : "erro", message: error.message };
  }

  const userId = created.user.id as string;

  await admin.from("profiles").update({ must_change_password: true }).eq("id", userId);
  await linkRoles(admin, studentId, holder.people_id, userId, student.is_minor);
  await upsertLog(admin, { student_id: studentId, email, status: "criado", user_id: userId, error_message: null }, holder.people_id);
  // Entrega segura pelo canal existente: link de recuperação (1h, uso único) no WhatsApp do cadastro.
  // Best-effort: sem WhatsApp a conta existe e a pessoa usa "Esqueci minha senha"/recepção gera provisória.
  try {
    const { canalWhatsApp } = await import("@/services/avisos/canais/escolher-canais.server");
    const { solicitarRecuperacao } = await import("@/services/recuperacao-senha.server");
    await solicitarRecuperacao({
      admin,
      whatsapp: canalWhatsApp(process.env),
      siteUrl: process.env["PUBLIC_SITE_URL"] ?? "https://www.flowfight.com.br",
      identificador: email,
    });
  } catch (e) {
    console.error("[provisioning] link de primeiro acesso não enviado:", e instanceof Error ? e.message : e);
  }

  return { status: "criado", userId };
}

async function linkRoles(
  admin: any,
  studentId: string,
  peopleId: string | null,
  userId: string,
  isMinor: boolean,
) {
  if (peopleId) {
    await admin.from("people").update({ user_id: userId }).eq("id", peopleId).is("user_id", null);
  }
  if (isMinor) {
    const { data: link } = await admin
      .from("guardian_students")
      .select("guardian_id")
      .eq("student_id", studentId)
      .eq("is_payer", true)
      .maybeSingle();
    if (link?.guardian_id) {
      await admin.from("guardians").update({ user_id: userId }).eq("id", link.guardian_id).is("user_id", null);
    }
  } else {
    await admin.from("students").update({ user_id: userId }).eq("id", studentId).is("user_id", null);
  }
}
