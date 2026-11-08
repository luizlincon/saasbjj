import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

const pedidoSchema = z.object({
  planIds: z.array(z.string().uuid()).nullable(),
  ciclos: z.array(z.enum(["mensal", "semestral", "anual"])).min(1),
  modo: z.enum(["somar", "percentual", "definir"]),
  quantia: z.number().finite().min(-100000).max(100000),
});

async function exigirAdmin(context: unknown, admin: any): Promise<string> {
  const userId = (context as { userId?: string }).userId;
  if (!userId) throw new Error("Não autenticado.");
  const { data: papel } = await admin
    .from("user_roles")
    .select("role")
    .eq("user_id", userId)
    .in("role", ["admin", "admin_master"])
    .limit(1)
    .maybeSingle();
  if (!papel) throw new Error("Acesso negado: somente a administração altera preços.");
  return userId;
}

/** Passo 1: mostra o que mudaria e quantos alunos seriam afetados. Não grava nada. */
export const preverReajusteFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => pedidoSchema.parse(d))
  .handler(async ({ data, context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { preverReajuste } = await import("@/services/reajuste.server");
    const admin: any = supabaseAdmin;
    await exigirAdmin(context, admin);
    return preverReajuste({ supabase: admin, pedido: data });
  });

/** Passo 2: depois da confirmação na tela, grava os preços e (se pedido) o valor dos alunos atuais. */
export const aplicarReajusteFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ pedido: pedidoSchema, aplicarAosAlunos: z.boolean() }).parse(d))
  .handler(async ({ data, context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { aplicarReajuste } = await import("@/services/reajuste.server");
    const admin: any = supabaseAdmin;
    const usuarioId = await exigirAdmin(context, admin);
    return aplicarReajuste({
      supabase: admin,
      pedido: data.pedido,
      aplicarAosAlunos: data.aplicarAosAlunos,
      usuarioId,
    });
  });
