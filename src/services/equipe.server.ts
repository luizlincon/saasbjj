import { academiaDoContexto } from "@/lib/tenant.server";
import { randomBytes } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";

/**
 * Cadastro de professor pela administração: cria (ou reaproveita) o login, marca troca de senha no primeiro acesso,
 * grava o professor em `teachers` e dá o papel `teacher`. Idempotente: repetir com o mesmo e-mail não duplica nada.
 */

export interface NovoProfessor {
  fullName: string;
  email: string;
  phone?: string | undefined;
  belt?: string | undefined;
}

export interface ResultadoProfessor {
  userId: string;
  /** Senha provisória (só quando a conta foi criada agora). Mostrada uma vez para a administração repassar. */
  senhaTemporaria: string | null;
  jaExistia: boolean;
}

export function gerarSenhaTemporaria(): string {
  // 12 caracteres URL-safe; o professor troca no primeiro acesso (must_change_password).
  return randomBytes(9).toString("base64url");
}

export async function cadastrarProfessor(
  admin: SupabaseClient,
  entrada: NovoProfessor,
  senhaFn: () => string = gerarSenhaTemporaria,
): Promise<ResultadoProfessor> {
  const email = entrada.email.trim().toLowerCase();
  const nome = entrada.fullName.trim().replace(/\s+/g, " ");
  const telefone = entrada.phone?.replace(/\D/g, "") || null;

  // 1. Conta de login: reaproveita se o e-mail já tem cadastro.
  const { data: existente, error: eBusca } = await admin
    .from("profiles")
    .select("id")
    .ilike("email", email)
    .limit(1)
    .maybeSingle();
  if (eBusca) throw eBusca;

  let userId: string;
  let senhaTemporaria: string | null = null;
  const jaExistia = !!existente;

  if (existente) {
    userId = (existente as { id: string }).id;
  } else {
    senhaTemporaria = senhaFn();
    const { data: criado, error: eCriar } = await admin.auth.admin.createUser({
      email,
      password: senhaTemporaria,
      email_confirm: true,
      app_metadata: { academia_id: academiaDoContexto() ?? undefined }, // só o servidor escreve app_metadata: define a academia do novo usuário
      user_metadata: { full_name: nome },
    });
    if (eCriar || !criado?.user) throw eCriar ?? new Error("Não foi possível criar o acesso.");
    userId = criado.user.id;
    const { error: eProf } = await admin
      .from("profiles")
      .update({ full_name: nome, phone: telefone, must_change_password: true })
      .eq("id", userId);
    if (eProf) throw eProf;
  }

  // 2. Papel de professor.
  const { error: eRole } = await admin
    .from("user_roles")
    .upsert({ user_id: userId, role: "teacher" }, { onConflict: "user_id,role", ignoreDuplicates: true });
  if (eRole) throw eRole;

  // 2b. Permissões padrão do professor (cadastro facial fica a critério da administração, em Colaboradores).
  const { PERMISSOES_PADRAO_PROFESSOR, migracaoPendente } = await import("@/lib/permissoes");
  const { error: ePerm } = await admin
    .from("colaborador_permissoes")
    .upsert(PERMISSOES_PADRAO_PROFESSOR.map((permissao) => ({ user_id: userId, permissao })), { onConflict: "user_id,permissao", ignoreDuplicates: true });
  // Banco sem a migration de permissões: o professor segue com o padrão pelo papel (ver migracaoPendente).
  if (ePerm && !migracaoPendente(ePerm)) throw ePerm;

  // 3. Registro do professor (um por login).
  const { data: jaTem, error: eTem } = await admin
    .from("teachers")
    .select("id")
    .eq("user_id", userId)
    .limit(1)
    .maybeSingle();
  if (eTem) throw eTem;
  if (jaTem) {
    const { error: eUp } = await admin
      .from("teachers")
      .update({ full_name: nome, email, phone: telefone, ...(entrada.belt ? { belt: entrada.belt } : {}), active: true })
      .eq("id", (jaTem as { id: string }).id);
    if (eUp) throw eUp;
  } else {
    const { error: eIns } = await admin.from("teachers").insert({
      user_id: userId,
      full_name: nome,
      email,
      phone: telefone,
      belt: entrada.belt ?? null,
      active: true,
    });
    if (eIns) throw eIns;
  }

  return { userId, senhaTemporaria, jaExistia };
}
