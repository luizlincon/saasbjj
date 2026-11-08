import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

const resolveIdentitySchema = z.object({
  studentId: z.string().uuid(),
  decision: z.enum(["same_person", "different_person", "keep_pending"]),
  targetPeopleId: z.string().uuid().optional(),
  reason: z.string().optional(),
});

export const resolveIdentity = createServerFn({ method: "POST" })
  .inputValidator((data) => resolveIdentitySchema.parse(data))
  .handler(async ({ data }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { getOptionalUserId } = await import("@/lib/auth-context.server");
    const { getOrCreatePerson } = await import("@/lib/people-utils");

    const authUserId = await getOptionalUserId();
    if (!authUserId) throw new Error("Unauthorized");

    // Verificar se o usuário é admin
    const { data: roleData } = await supabaseAdmin
      .from("user_roles")
      .select("role")
      .eq("user_id", authUserId)
      .in("role", ["admin", "admin_master"])
      // limit(1): quem acumula papéis (ex.: admin e admin_master) não pode ser barrado por erro de várias linhas.
      .limit(1)
      .maybeSingle();

    if (!roleData) throw new Error("Acesso negado: Requer privilégios administrativos.");

    // Buscar o estudante
    const { data: student, error: studentError } = await supabaseAdmin
      .from("students")
      .select("*")
      .eq("id", data.studentId)
      .maybeSingle();

    if (studentError || !student) throw new Error("Estudante não encontrado.");
    if (student.people_id && data.decision !== "keep_pending") {
      throw new Error("Este estudante já possui uma identidade vinculada.");
    }

    const oldPeopleId = student.people_id;
    let newPeopleId = oldPeopleId;

    if (data.decision === "same_person") {
      if (!data.targetPeopleId) throw new Error("ID da identidade alvo é obrigatório para 'mesma pessoa'.");
      
      // Validar se já existe outro student com esse people_id
      const { data: existing } = await supabaseAdmin
        .from("students")
        .select("id")
        .eq("people_id", data.targetPeopleId)
        .maybeSingle();
      
      if (existing) throw new Error("Esta identidade já está vinculada a outro estudante.");

      newPeopleId = data.targetPeopleId;
    } else if (data.decision === "different_person") {
      // Criar nova identidade baseada nos dados do estudante
      newPeopleId = await getOrCreatePerson({
        full_name: student.full_name,
        birth_date: student.birth_date || null,
        cpf: student.cpf || null,
        phone: student.phone || null,
        email: student.email || null,
        user_id: null
      }, supabaseAdmin);
    }

    // Atualizar o estudante se houver mudança
    if (newPeopleId !== oldPeopleId) {
      const { error: updateError } = await supabaseAdmin
        .from("students")
        .update({ people_id: newPeopleId })
        .eq("id", data.studentId);
      
      if (updateError) throw new Error("Erro ao atualizar o estudante.");
    }

    // Registrar log de auditoria
    await supabaseAdmin.from("identity_resolution_logs").insert({
      admin_user_id: authUserId,
      student_id: data.studentId,
      people_id_old: oldPeopleId || null,
      people_id_new: newPeopleId || null,
      decision: data.decision,
      reason: data.reason ?? null,
    });

    return { success: true, peopleId: newPeopleId };
  });
