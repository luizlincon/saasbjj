import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

/** Reenviar as boas-vindas de um aluno novo (aba Matrículas do mês). Só a administração. */
export const reenviarBoasVindasFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ studentId: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    const { data: isAdmin } = await (context.supabase as { rpc: (n: string) => PromiseLike<{ data: unknown }> }).rpc("is_admin");
    if (!isAdmin) throw new Error("Apenas a administração pode reenviar as boas-vindas.");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { reenviarBoasVindas } = await import("./avisos/matricula-confirmada.server");
    return reenviarBoasVindas(supabaseAdmin as never, data.studentId, { portal: process.env["PUBLIC_SITE_URL"] });
  });
