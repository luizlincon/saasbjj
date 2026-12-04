import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

/** Ranking de presença dos adultos: só quem autorizou aparece (escopo no servidor). */
export const rankingAdultosFn = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ periodo: z.enum(["mes", "ano"]) }).parse(d))
  .handler(async ({ context, data }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { rankingAdultos } = await import("@/services/ranking.server");
    return rankingAdultos({ supabase: supabaseAdmin as never, userId: (context as { userId: string }).userId, periodo: data.periodo });
  });

/** Entrar ou sair do ranking (o próprio aluno, adulto). */
export const definirParticipacaoFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ visivel: z.boolean() }).parse(d))
  .handler(async ({ context, data }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { definirParticipacao } = await import("@/services/ranking.server");
    return definirParticipacao({ supabase: supabaseAdmin as never, userId: (context as { userId: string }).userId, visivel: data.visivel });
  });
