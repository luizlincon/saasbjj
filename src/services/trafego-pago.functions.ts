import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { PLATAFORMAS } from "@/lib/trafego-pago";

const PLATAFORMA = z.enum(PLATAFORMAS);

/** Só administração (admin e admin master). Devolve as dependências do serviço. */
async function prepararAdmin(context: unknown) {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const admin: any = supabaseAdmin;
  const userId = (context as { userId?: string }).userId;
  if (!userId) throw new Error("Não autenticado.");
  const { data: papel } = await admin.from("user_roles").select("role").eq("user_id", userId).in("role", ["admin", "admin_master"]).limit(1).maybeSingle();
  if (!papel) throw new Error("Acesso negado: somente a administração.");
  return { supabase: admin, segredoMestre: process.env["TRAFEGO_CRYPTO_KEY"], userId };
}

/** Situação das duas conexões. Nunca devolve token: só máscara. */
export const trafegoConexoesFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { listarConexoes } = await import("./trafego-pago.server");
    return listarConexoes(await prepararAdmin(context));
  });

export const salvarConexaoTrafegoFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ plataforma: PLATAFORMA, campos: z.record(z.string(), z.string().max(2000)) }).parse(d))
  .handler(async ({ context, data }) => {
    const { salvarConexao } = await import("./trafego-pago.server");
    return salvarConexao(await prepararAdmin(context), data.plataforma, data.campos);
  });

export const testarConexaoTrafegoFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ plataforma: PLATAFORMA }).parse(d))
  .handler(async ({ context, data }) => {
    const { testarConexao } = await import("./trafego-pago.server");
    return testarConexao(await prepararAdmin(context), data.plataforma);
  });

export const removerConexaoTrafegoFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ plataforma: PLATAFORMA }).parse(d))
  .handler(async ({ context, data }) => {
    const { removerConexao } = await import("./trafego-pago.server");
    await removerConexao(await prepararAdmin(context), data.plataforma);
    return { ok: true as const };
  });

/** Funil de vendas do tráfego pago (visitas → leads → matrículas → pagantes, com gasto do Meta se conectado). Só administração; leitura pura. */
export const funilTrafegoFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ dias: z.union([z.literal(7), z.literal(30), z.literal(90)]) }).parse(d))
  .handler(async ({ context, data }) => {
    const { supabase, segredoMestre } = await prepararAdmin(context);
    const { carregarFunil } = await import("./funil.server");
    const funil = await carregarFunil(supabase, data.dias, { segredoMestre });
    const site = (process.env["PUBLIC_SITE_URL"] ?? "https://www.progressivebjj.com.br").replace(/\/+$/, "");
    const { academiaAtual } = await import("./academia-atual.server");
    return { ...funil, site, academiaSlug: (await academiaAtual())?.slug ?? null };
  });
