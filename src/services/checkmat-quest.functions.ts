import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

/** FlowFight Quest, tela principal: dados do aluno logado e dos dependentes dele (escopo no servidor, somente leitura). */
export const questDoUsuarioFn = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { questDoUsuario } = await import("@/services/checkmat-quest.server");
    return questDoUsuario({ supabase: supabaseAdmin as never, userId: (context as { userId: string }).userId });
  });
