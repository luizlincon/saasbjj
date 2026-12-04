import type { SupabaseClient } from "@supabase/supabase-js";

/**
 * Ids dos alunos que são "do usuário": o próprio cadastro de aluno e os dependentes de que é responsável. As telas do aluno leem
 * pelo navegador (RLS); para um aluno comum a RLS já limita a isso, mas para quem tem papel de administração ela libera a academia
 * toda, então a tela do aluno filtra por estes ids (senão "Ver como aluno" mostraria todos os alunos como se fossem do usuário).
 */
export async function idsDosMeusAlunos(client: SupabaseClient, userId: string): Promise<string[]> {
  const [proprios, responsavel] = await Promise.all([
    client.from("students").select("id").eq("user_id", userId),
    client.from("guardians").select("id").eq("user_id", userId),
  ]);
  if (proprios.error) throw proprios.error;
  if (responsavel.error) throw responsavel.error;

  const ids = new Set(((proprios.data ?? []) as Array<{ id: string }>).map((a) => a.id));
  const guardianIds = ((responsavel.data ?? []) as Array<{ id: string }>).map((g) => g.id);
  if (guardianIds.length > 0) {
    const { data, error } = await client.from("guardian_students").select("student_id").in("guardian_id", guardianIds);
    if (error) throw error;
    for (const v of (data ?? []) as Array<{ student_id: string }>) ids.add(v.student_id);
  }
  return [...ids];
}
