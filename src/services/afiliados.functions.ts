import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

/** Só a administração (admin ou admin_master) mexe no programa de afiliados. */
async function exigirAdmin(context: { userId: string }, admin: any): Promise<void> {
  const { data: papeis } = await admin.from("user_roles").select("role").eq("user_id", context.userId);
  const roles = ((papeis ?? []) as Array<{ role: string }>).map((r) => r.role);
  if (!roles.includes("admin") && !roles.includes("admin_master")) throw new Error("Acesso negado.");
}

/** Aprovar ou recusar cadastro de afiliado é só do super admin (admin_master). */
async function exigirSuperAdmin(context: { userId: string }, admin: any): Promise<void> {
  const { data: papeis } = await admin.from("user_roles").select("role").eq("user_id", context.userId);
  const roles = ((papeis ?? []) as Array<{ role: string }>).map((r) => r.role);
  if (!roles.includes("admin_master")) throw new Error("Acesso negado. Só o super admin aprova ou recusa afiliados.");
}

async function admin() {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  return supabaseAdmin as any;
}

const dados = z.object({
  nome: z.string().min(2).max(120),
  cpf: z.string().max(20),
  telefone: z.string().max(30).nullish(),
  email: z.string().max(160).nullish(),
  pixTipo: z.enum(["CPF", "CNPJ", "EMAIL", "PHONE", "EVP"]).nullish(),
  pixChave: z.string().max(120).nullish(),
  percentual: z.number().gt(0).lte(100).optional(),
  observacao: z.string().max(300).nullish(),
  codigo: z.string().max(12).optional(),
});

/** Lista os afiliados com o resumo (indicados, aguardando, a pagar, pago) e o endereço do site para montar o link. */
export const listarAfiliadosFn = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const a = await admin();
    await exigirAdmin(context, a);
    const { listarAfiliados, listarConvites } = await import("./afiliados.server");
    const r = await listarAfiliados(a);
    const convites = r.disponivel ? await listarConvites(a) : [];
    return { ...r, convites, site: (process.env["PUBLIC_SITE_URL"] ?? "https://www.progressivebjj.com.br").replace(/\/+$/, "") };
  });

export const criarAfiliadoFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => dados.parse(d))
  .handler(async ({ data, context }) => {
    const a = await admin();
    await exigirAdmin(context, a);
    const { criarAfiliado } = await import("./afiliados.server");
    return criarAfiliado(a, data, context.userId);
  });

export const atualizarAfiliadoFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => dados.omit({ codigo: true }).extend({ id: z.string().uuid(), ativo: z.boolean().optional() }).parse(d))
  .handler(async ({ data, context }) => {
    const a = await admin();
    await exigirAdmin(context, a);
    const { atualizarAfiliado } = await import("./afiliados.server");
    const { id, ...resto } = data;
    await atualizarAfiliado(a, id, resto);
    return { ok: true as const };
  });

export const definirAfiliadoAtivoFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ id: z.string().uuid(), ativo: z.boolean() }).parse(d))
  .handler(async ({ data, context }) => {
    const a = await admin();
    await exigirAdmin(context, a);
    const { definirAtivo } = await import("./afiliados.server");
    await definirAtivo(a, data.id, data.ativo);
    return { ok: true as const };
  });

/** Gera o link de convite (uso único, 14 dias) para a administração enviar a quem vai se cadastrar como afiliado. */
export const criarConviteFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ nota: z.string().max(120).nullish(), percentual: z.number().gt(0).lte(100).optional(), multiuso: z.boolean().optional() }).parse(d))
  .handler(async ({ data, context }) => {
    const a = await admin();
    await exigirAdmin(context, a);
    const { criarConvite } = await import("./afiliados.server");
    return criarConvite(a, { nota: data.nota, percentual: data.percentual, multiuso: data.multiuso, por: context.userId });
  });

export const revogarConviteFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ id: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    const a = await admin();
    await exigirAdmin(context, a);
    const { revogarConvite } = await import("./afiliados.server");
    await revogarConvite(a, data.id);
    return { ok: true as const };
  });

/** Aprova ou recusa um cadastro feito pelo convite. */
export const decidirCadastroFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ id: z.string().uuid(), decisao: z.enum(["aprovar", "recusar"]), motivo: z.string().max(300).optional() }).parse(d))
  .handler(async ({ data, context }) => {
    const a = await admin();
    await exigirSuperAdmin(context, a);
    const { decidirCadastro } = await import("./afiliados.server");
    await decidirCadastro(a, { ...data, por: context.userId });
    return { ok: true as const };
  });

export const indicacoesDoAfiliadoFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ afiliadoId: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    const a = await admin();
    await exigirAdmin(context, a);
    const { indicacoesDoAfiliado } = await import("./afiliados.server");
    return indicacoesDoAfiliado(a, data.afiliadoId);
  });

export const pagarComissoesFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z.object({ afiliadoId: z.string().uuid(), indicacaoIds: z.array(z.string().uuid()).min(1).max(200), pagoEm: z.string().max(10), observacao: z.string().max(200).optional() }).parse(d),
  )
  .handler(async ({ data, context }) => {
    const a = await admin();
    await exigirAdmin(context, a);
    const { pagarComissoes } = await import("./afiliados.server");
    return pagarComissoes(a, { ...data, por: context.userId });
  });

export const cancelarIndicacaoFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ id: z.string().uuid(), motivo: z.string().min(3).max(300) }).parse(d))
  .handler(async ({ data, context }) => {
    const a = await admin();
    await exigirAdmin(context, a);
    const { cancelarIndicacao } = await import("./afiliados.server");
    await cancelarIndicacao(a, data.id, data.motivo);
    return { ok: true as const };
  });
