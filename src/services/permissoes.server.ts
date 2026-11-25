import type { Permissao } from "@/lib/permissoes";

type ClienteRpc = { rpc: (nome: string, args?: Record<string, unknown>) => PromiseLike<{ data: unknown; error: unknown }> };

/**
 * Confere a permissão com o cliente de SERVIÇO (server functions que usam `supabaseAdmin`): o usuário vem do token.
 * Administração passa sempre; professor precisa ter a permissão ligada na aba Colaboradores.
 */
export async function exigirPermissaoDoUsuario(admin: ClienteRpc, userId: string | undefined, permissao: Permissao, mensagem?: string): Promise<string> {
  if (!userId) throw new Error("Não autenticado.");
  const { data, error } = await admin.rpc("usuario_tem_permissao", { _user_id: userId, _permissao: permissao });
  if (error) throw error;
  if (data !== true) throw new Error(mensagem ?? "Sem permissão para esta ação. Peça à administração em Colaboradores.");
  return userId;
}

/** Confere a permissão com o cliente do PRÓPRIO usuário (o banco usa o login dele). */
export async function exigirPermissao(cliente: ClienteRpc, permissao: Permissao, mensagem?: string): Promise<void> {
  const { data, error } = await cliente.rpc("tem_permissao", { _permissao: permissao });
  if (error) throw error;
  if (data !== true) throw new Error(mensagem ?? "Sem permissão para esta ação. Peça à administração em Colaboradores.");
}

/** É administração (admin ou master)? Com o cliente de serviço. */
export async function ehAdministracao(admin: { from: (t: string) => any }, userId: string): Promise<boolean> {
  const { data } = await admin.from("user_roles").select("role").eq("user_id", userId).in("role", ["admin", "admin_master"]).limit(1).maybeSingle();
  return !!data;
}
