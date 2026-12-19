import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

/** Só administração da academia (o `admin_master` de cada academia). */
async function exigirAdmin(context: unknown): Promise<void> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const userId = (context as { userId?: string }).userId;
  if (!userId) throw new Error("Não autenticado.");
  const { data } = await (supabaseAdmin as any).from("user_roles").select("role").eq("user_id", userId).in("role", ["admin", "admin_master"]).limit(1).maybeSingle();
  if (!data) throw new Error("Acesso negado: somente a administração.");
}

export const statusAsaasFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await exigirAdmin(context);
    const { statusDoAsaas } = await import("./integracoes.server");
    return statusDoAsaas();
  });

/** Devolve o token do webhook UMA vez: ele vai no painel do Asaas e não é mostrado de novo. */
export const salvarAsaasFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ apiKey: z.string().max(400) }).parse(d))
  .handler(async ({ context, data }) => {
    await exigirAdmin(context);
    const { salvarAsaas } = await import("./integracoes.server");
    return salvarAsaas(data.apiKey);
  });

export const removerAsaasFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await exigirAdmin(context);
    const { removerAsaas } = await import("./integracoes.server");
    await removerAsaas();
    return { ok: true as const };
  });

export const statusWhatsAppFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await exigirAdmin(context);
    const { statusDoWhatsApp } = await import("./integracoes.server");
    return statusDoWhatsApp();
  });

export const salvarWhatsAppFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z.object({ url: z.string().max(300), instance: z.string().max(80), apiKey: z.string().max(400), numeroDono: z.string().max(30).optional() }).parse(d),
  )
  .handler(async ({ context, data }) => {
    await exigirAdmin(context);
    const { salvarWhatsApp } = await import("./integracoes.server");
    await salvarWhatsApp(data);
    return { ok: true as const };
  });

export const removerWhatsAppFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await exigirAdmin(context);
    const { removerWhatsApp } = await import("./integracoes.server");
    await removerWhatsApp();
    return { ok: true as const };
  });
