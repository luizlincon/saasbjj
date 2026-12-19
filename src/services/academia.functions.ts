import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

/** Marca e slug da academia desta requisição (usuário logado: a dele; visitante: a do link). Público de propósito. */
export const academiaAtualFn = createServerFn({ method: "GET" }).handler(async () => {
  const { academiaAtual } = await import("./academia-atual.server");
  return academiaAtual();
});

/** Só administração da academia. O navegador nunca diz de qual academia se trata. */
export const salvarMarcaFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z.object({ nome: z.string().max(120), logoUrl: z.string().max(600).nullish(), corPrimaria: z.string().max(20).nullish() }).parse(d),
  )
  .handler(async ({ context, data }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: papel } = await (supabaseAdmin as any).from("user_roles").select("role").eq("user_id", (context as { userId: string }).userId).in("role", ["admin", "admin_master"]).limit(1).maybeSingle();
    if (!papel) throw new Error("Acesso negado: somente a administração.");
    const { salvarMarca } = await import("./academia-atual.server");
    await salvarMarca(data);
    return { ok: true as const };
  });
