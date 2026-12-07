import { migracaoPendente, permitidoPeloPapel, type Permissao } from "@/lib/permissoes";

type ClienteRpc = { rpc: (nome: string, args?: Record<string, unknown>) => PromiseLike<{ data: unknown; error: unknown }> };

const NEGADO = "Sem permissão para esta ação. Peça à administração em Colaboradores.";

/** Papéis do usuário pelo cliente de SERVIÇO (usado só quando a migration de permissões ainda não está no banco). */
async function papeisDoUsuario(admin: unknown, userId: string): Promise<string[]> {
  const { data } = await (admin as { from: (t: string) => any }).from("user_roles").select("role").eq("user_id", userId);
  return ((data ?? []) as Array<{ role: string }>).map((r) => r.role);
}

/** O usuário (por id) tem a permissão? Cliente de SERVIÇO. Banco sem a migration: cai na regra pelo papel. */
export async function temPermissaoDoUsuario(admin: ClienteRpc, userId: string, permissao: Permissao): Promise<boolean> {
  const { data, error } = await admin.rpc("usuario_tem_permissao", { _user_id: userId, _permissao: permissao });
  if (error) {
    if (!migracaoPendente(error)) throw error;
    return permitidoPeloPapel(await papeisDoUsuario(admin, userId), permissao);
  }
  return data === true;
}

/**
 * Confere a permissão com o cliente de SERVIÇO (server functions que usam `supabaseAdmin`): o usuário vem do token.
 * Administração passa sempre; professor precisa ter a permissão ligada na aba Colaboradores.
 */
export async function exigirPermissaoDoUsuario(admin: ClienteRpc, userId: string | undefined, permissao: Permissao, mensagem?: string): Promise<string> {
  if (!userId) throw new Error("Não autenticado.");
  if (!(await temPermissaoDoUsuario(admin, userId, permissao))) throw new Error(mensagem ?? NEGADO);
  return userId;
}

/**
 * Confere a permissão com o cliente do PRÓPRIO usuário (o banco usa o login dele). Banco sem a migration: cai na regra
 * pelo papel, lendo os papéis do próprio usuário (a regra do banco deixa cada um ler os seus).
 */
export async function exigirPermissao(cliente: ClienteRpc, permissao: Permissao, mensagem?: string): Promise<void> {
  const { data, error } = await cliente.rpc("tem_permissao", { _permissao: permissao });
  if (!error) {
    if (data !== true) throw new Error(mensagem ?? NEGADO);
    return;
  }
  if (!migracaoPendente(error)) throw error;
  const { data: papeis, error: ePapeis } = await (cliente as unknown as { from: (t: string) => any }).from("user_roles").select("role");
  if (ePapeis) throw ePapeis;
  const lista = ((papeis ?? []) as Array<{ role: string }>).map((r) => r.role);
  if (!permitidoPeloPapel(lista, permissao)) throw new Error(mensagem ?? NEGADO);
}

/** É administração (admin ou master)? Com o cliente de serviço. */
export async function ehAdministracao(admin: { from: (t: string) => any }, userId: string): Promise<boolean> {
  const { data } = await admin.from("user_roles").select("role").eq("user_id", userId).in("role", ["admin", "admin_master"]).limit(1).maybeSingle();
  return !!data;
}
