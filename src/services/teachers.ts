import { supabase } from "@/integrations/supabase/client";

/** Diretório público de professores: apenas nome, faixa e situação. */
export async function teacherDirectory() {
  const { data, error } = await supabase
    .from("teachers_directory")
    .select("id, full_name, belt, active");
  if (error) throw error;
  return data ?? [];
}

/** Cadastro completo (com contato) — somente admin/próprio professor via RLS. */
export async function teacherRecords() {
  const { data, error } = await supabase
    .from("teachers")
    .select("id, full_name, email, phone, belt, active, user_id")
    .order("full_name");
  if (error) throw error;
  return data ?? [];
}
