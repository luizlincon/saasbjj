import { supabase } from "@/integrations/supabase/client";
import type { AppRole } from "@/lib/checkmat";

/** Papéis do usuário autenticado (RLS: cada um só enxerga os próprios). */
export async function fetchRoles(userId: string): Promise<AppRole[]> {
  const { data, error } = await supabase.from("user_roles").select("role").eq("user_id", userId);
  if (error) throw error;
  return (data ?? []).map((r) => r.role as AppRole);
}

/** Existe algum administrador provisionado? (função SECURITY DEFINER) */
export async function adminExists(): Promise<boolean> {
  const { data, error } = await supabase.rpc("admin_exists");
  if (error) throw error;
  return Boolean(data);
}

/** Ativação única do primeiro administrador via código secreto. */
export async function claimInitialAdmin(code: string): Promise<void> {
  const { error } = await supabase.rpc("claim_initial_admin", { _code: code.trim() });
  if (error) throw error;
}

/** Somente admin. O banco recusa alterar o próprio papel. */
export async function setUserRole(userId: string, role: AppRole, enable: boolean): Promise<void> {
  const { error } = await supabase.rpc("set_user_role", {
    _user_id: userId,
    _role: role,
    _enable: enable,
  });
  if (error) throw error;
}

export async function listUsers() {
  const { data, error } = await supabase.rpc("admin_list_users");
  if (error) throw error;
  return data ?? [];
}
