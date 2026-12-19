// Server-only. Cria uma academia nova (SaaS) com o dono como administrador. Usa o cliente BRUTO: ainda não há contexto.
import type { SupabaseClient } from "@supabase/supabase-js";
import { supabaseAdminBruto } from "@/integrations/supabase/client.server";
import { temErros, TRIAL_DIAS_PADRAO, validarCadastro, type EntradaDoCadastro, type ErrosDoCadastro } from "@/lib/academia-cadastro";

type Cliente = Pick<SupabaseClient, "from" | "rpc" | "auth">;

export type ResultadoDoCadastro =
  | { ok: true; slug: string; academiaId: string }
  | { ok: false; erros: ErrosDoCadastro; mensagem?: string };

const normalizar = (e: EntradaDoCadastro): EntradaDoCadastro => ({
  nomeAcademia: e.nomeAcademia.trim(),
  slug: e.slug.trim().toLowerCase(),
  nomeDono: e.nomeDono.trim(),
  email: e.email.trim().toLowerCase(),
  senha: e.senha,
  ...(e.telefone?.trim() ? { telefone: e.telefone.trim() } : {}),
});

export async function criarAcademia(entrada: EntradaDoCadastro, admin: Cliente = supabaseAdminBruto as unknown as Cliente): Promise<ResultadoDoCadastro> {
  const e = normalizar(entrada);
  const erros = validarCadastro(e);
  if (temErros(erros)) return { ok: false, erros };

  const { data: existente, error: eSlug } = await admin.from("academias").select("id").eq("slug", e.slug).maybeSingle();
  if (eSlug) throw eSlug;
  if (existente) return { ok: false, erros: { slug: "Este endereço já está em uso. Escolha outro." } };

  const { data: id, error: eCriar } = await admin.rpc("saas_criar_academia", { _nome: e.nomeAcademia, _slug: e.slug, _trial_dias: TRIAL_DIAS_PADRAO });
  if (eCriar || !id) {
    // 23505 = outro cadastro pegou o mesmo endereço entre a consulta e a criação.
    if ((eCriar as { code?: string } | null)?.code === "23505") return { ok: false, erros: { slug: "Este endereço já está em uso. Escolha outro." } };
    throw eCriar ?? new Error("Não foi possível criar a academia.");
  }
  const academiaId = String(id);

  const desfazer = async (userId?: string) => {
    if (userId) await admin.auth.admin.deleteUser(userId);
    // Apagar a academia leva junto tudo que nasceu nela (ON DELETE CASCADE). Mas a auditoria do Quest é imutável e
    // barra o DELETE: sem tratar o erro, a academia ficava órfã e o endereço ocupado para sempre. Nesse caso ela é
    // marcada como cancelada e libera o endereço (a linha fica, sem dono e sem acesso).
    const { error } = await admin.from("academias").delete().eq("id", academiaId);
    if (error) {
      console.error("[saas] não consegui apagar a academia criada pela metade; marcando como cancelada:", error);
      await admin.from("academias").update({ status: "cancelada", slug: `removida-${academiaId}` }).eq("id", academiaId);
    }
  };

  const { data: criado, error: eUsuario } = await admin.auth.admin.createUser({
    email: e.email,
    password: e.senha,
    email_confirm: true,
    app_metadata: { academia_id: academiaId }, // só o servidor escreve app_metadata
    user_metadata: { full_name: e.nomeDono, phone: e.telefone ?? null },
  });
  if (eUsuario || !criado?.user) {
    await desfazer();
    if (/already|registered|exists/i.test(eUsuario?.message ?? "")) {
      return { ok: false, erros: { email: "Este e-mail já tem cadastro. Entre com ele ou use outro." } };
    }
    throw eUsuario ?? new Error("Não foi possível criar o acesso do dono.");
  }
  const userId = criado.user.id;

  // O gatilho do banco já pôs o dono na academia e como aluno; aqui ele vira administrador.
  const { error: ePapel } = await admin.from("user_roles").upsert(
    [
      { user_id: userId, role: "admin" },
      { user_id: userId, role: "admin_master" },
    ],
    { onConflict: "user_id,role" },
  );
  if (ePapel) {
    await desfazer(userId);
    throw ePapel;
  }
  return { ok: true, slug: e.slug, academiaId };
}
