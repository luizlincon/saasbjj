import { supabase } from "@/integrations/supabase/client";
import { normalizeName } from "@/lib/name-utils";

export type StudentInput = {
  full_name: string;
  birth_date: string;
  cpf: string | null;
  phone: string | null;
  email: string | null;
  is_minor: boolean;
  user_id: string | null;
  /** Identidade central resolvida no SERVIDOR. Nunca escolhida pelo frontend. */
  people_id?: string | null;
};

export async function createStudent(input: StudentInput): Promise<string> {
  const cpfClean = input.cpf ? input.cpf.replace(/\D/g, "") : null;
  const nameNormalized = normalizeName(input.full_name);

  // 1. Verificar se o CPF já existe
  if (cpfClean) {
    const { data: existing, error: checkError } = await supabase
      .from("students")
      .select("id, status, user_id")
      .eq("cpf", cpfClean)
      .maybeSingle();

    if (checkError) throw checkError;

    if (existing) {
      // Se o aluno for ativo, bloquear
      if (existing.status === "ativo") {
        throw new Error("Já existe um aluno cadastrado com este CPF.");
      }
      
      // Se for inativo, podemos reutilizar. 
      // Mas por segurança, garantimos que o user_id bata se estiver logado
      if (input.user_id && existing.user_id && existing.user_id !== input.user_id) {
        throw new Error("Este CPF já está vinculado a outra conta.");
      }

      // Atualizar o aluno existente para o novo user_id se necessário e manter inativo
      const { error: updateError } = await supabase
        .from("students")
        .update({ 
          full_name: nameNormalized, 
          phone: input.phone, 
          email: input.email, 
          user_id: input.user_id,
          ...(input.people_id ? { people_id: input.people_id } : {}),
        })
        .eq("id", existing.id);
      
      if (updateError) throw updateError;
      return existing.id;
    }
  }

  // 2. Se não encontrou por CPF (ou CPF é null), criar novo
  const { data, error } = await supabase
    .from("students")
    .insert({ 
      ...input, 
      full_name: nameNormalized, 
      cpf: cpfClean, 
      status: "inativo" as const,
      ...(input.people_id ? { people_id: input.people_id } : {}),
    })
    .select("id")
    .single();

  if (error) {
    if (error.code === "23505") {
      // Como removemos o índice de Nome+Nascimento, se der 23505 aqui
      // é provavelmente o CPF (se não pegamos no select anterior por race condition)
      // ou o user_id (caso o usuário já tenha um aluno)
      if (error.message?.includes("cpf")) {
        throw new Error("Já existe um aluno cadastrado com este CPF.");
      }
      if (error.message?.includes("user_id")) {
        throw new Error("Você já possui um cadastro de aluno vinculado a esta conta.");
      }
      throw new Error("Erro de duplicidade no cadastro.");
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

/**
 * Aluno menor de idade: criado por função controlada no banco, sempre vinculado
 * ao responsável da conta que está matriculando (nunca fica sem dono).
 */
export async function createMinorStudent(input: {
  full_name: string;
  birth_date: string;
  cpf: string | null;
  phone: string | null;
  email: string | null;
  guardian_id: string;
  /** Identidade central resolvida no SERVIDOR. Nunca escolhida pelo frontend. */
  people_id?: string | null;
}): Promise<string> {
  const cpfClean = input.cpf ? input.cpf.replace(/\D/g, "") : null;
  const nameNormalized = normalizeName(input.full_name);

  // 1. Tentar localizar por CPF se informado
  if (cpfClean) {
    const { data: existing, error: checkError } = await supabase
      .from("students")
      .select("id, status")
      .eq("cpf", cpfClean)
      .maybeSingle();

    if (checkError) throw checkError;

    if (existing) {
      if (existing.status === "ativo") {
        throw new Error("Já existe um aluno cadastrado com este CPF.");
      }
      
      // Reutilizar aluno inativo
      const { error: updateError } = await supabase
        .from("students")
        .update({ 
          full_name: nameNormalized, 
          phone: input.phone, 
          email: input.email,
          ...(input.people_id ? { people_id: input.people_id } : {}),
        })
        .eq("id", existing.id);
      
      if (updateError) throw updateError;
      
      // Garantir vínculo com o responsável (upsert no vínculo)
      await supabase.from("guardian_students").upsert({
        guardian_id: input.guardian_id,
        student_id: existing.id,
        is_payer: true
      }, { onConflict: 'guardian_id,student_id' });

      return existing.id;
    }
  }

  // 2. Criar novo aluno menor via RPC (que já cuida da lógica de RLS e vínculo)
  // A RPC create_minor_student foi auditada e precisa ser resiliente.
  // Como removemos o UNIQUE no banco, a RPC não falhará por Nome+Nascimento.
  const { data, error } = await supabase.rpc("create_minor_student", {
    _full_name: nameNormalized,
    _birth_date: input.birth_date,
    _cpf: cpfClean ?? "",
    _phone: input.phone ?? "",
    _email: input.email ?? "",
    _guardian_id: input.guardian_id,
  });

  if (error) {
    if (error.code === "23505") {
      throw new Error("Já existe um aluno cadastrado com este CPF.");
    }
    throw error;
  }

  const studentId = data as string;
  if (input.people_id) {
    await supabase.from("students").update({ people_id: input.people_id }).eq("id", studentId);
  }
  return studentId;
}
