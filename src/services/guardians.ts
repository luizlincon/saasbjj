import { supabase } from "@/integrations/supabase/client";
import { normalizeName } from "@/lib/name-utils";

export type GuardianInput = {
  full_name: string;
  cpf: string;
  phone: string;
  email: string | null;
  /** Identidade central resolvida no SERVIDOR. Nunca escolhida pelo frontend. */
  people_id?: string | null;
};

/**
 * Um responsável por usuário / por CPF. Nunca duplica: reaproveita o registro
 * existente (por user_id ou CPF) e apenas atualiza os dados de contato.
 */
export async function upsertGuardianForUser(
  userId: string,
  input: GuardianInput,
): Promise<string> {
  const cpf = input.cpf.replace(/\D/g, "");

  const { data: byUser, error: e1 } = await supabase
    .from("guardians")
    .select("id")
    .eq("user_id", userId)
    .maybeSingle();
  if (e1) throw e1;

  if (byUser) {
    const { error } = await supabase
      .from("guardians")
      .update({
        full_name: normalizeName(input.full_name),
        cpf,
        phone: input.phone,
        email: input.email,
        ...(input.people_id ? { people_id: input.people_id } : {}),
      })
      .eq("id", byUser.id);
    if (error) throw error;
    return byUser.id;
  }

  const { data, error } = await supabase
    .from("guardians")
    .insert({
      user_id: userId,
      full_name: normalizeName(input.full_name),
      cpf,
      phone: input.phone,
      email: input.email,
      people_id: input.people_id!, // Agora obrigatório após hardening
    })
    .select("id")
    .single();
  if (error) {
    if (error.code === "23505") {
      throw new Error("Já existe um responsável cadastrado com este CPF.");
    }
    throw error;
  }
  return data.id;
}

/** Vincula aluno ao responsável sem duplicar o vínculo. */
export async function linkGuardianToStudent(
  guardianId: string,
  studentId: string,
  isPayer = true,
) {
  const { error } = await supabase
    .from("guardian_students")
    .upsert(
      { guardian_id: guardianId, student_id: studentId, is_payer: isPayer },
      { onConflict: "guardian_id,student_id", ignoreDuplicates: true },
    );
  if (error) throw error;
}
