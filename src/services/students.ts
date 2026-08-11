import { supabase } from "@/integrations/supabase/client";

export type StudentInput = {
  full_name: string;
  birth_date: string;
  cpf: string | null;
  phone: string | null;
  email: string | null;
  is_minor: boolean;
  user_id: string | null;
};

export async function createStudent(input: StudentInput): Promise<string> {
  const { data, error } = await supabase
    .from("students")
    .insert({ ...input, cpf: input.cpf ? input.cpf.replace(/\D/g, "") : null, status: "ativo" as const })
    .select("id")
    .single();
  if (error) {
    if (error.code === "23505") {
      throw new Error("Já existe um cadastro com este CPF ou com este nome e data de nascimento.");
    }
    if (error.code === "23514") {
      throw new Error("CPF inválido.");
    }
    throw error;
  }
  return data.id;
}

/** Situação financeira sem valores — o que professores podem enxergar. */
export async function financialStatus(studentIds?: string[]) {
  let q = supabase
    .from("student_financial_status")
    .select("student_id, full_name, status, overdue_count, max_days_late");
  if (studentIds?.length) q = q.in("student_id", studentIds);
  const { data, error } = await q;
  if (error) throw error;
  return data ?? [];
}
