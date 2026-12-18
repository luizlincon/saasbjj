import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { META_MAXIMA, META_MINIMA } from "@/lib/quest-evolucao";
import { PERIODOS_DO_QUEST } from "@/lib/ranking";

/**
 * Ranking do FlowFight Quest (Fase 8). O navegador só manda o aluno e o período; o servidor confere que o aluno é do usuário (ou
 * dependente dele), e nenhum dado de quem não autorizou sai daqui.
 */
export const rankingDoQuestFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data) =>
    z.object({ studentId: z.string().uuid(), periodo: z.enum(PERIODOS_DO_QUEST) }).parse(data),
  )
  .handler(async ({ data, context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { rankingDoQuest } = await import("@/services/ranking-quest.server");
    return rankingDoQuest({
      supabase: supabaseAdmin as never,
      userId: (context as { userId: string }).userId,
      studentId: data.studentId,
      periodo: data.periodo,
    });
  });

/** O RESPONSÁVEL liga ou desliga a participação de uma criança no ranking Kids (a própria criança não consegue). */
export const autorizarRankingKidsFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data) =>
    z.object({ studentId: z.string().uuid(), autorizado: z.boolean() }).parse(data),
  )
  .handler(async ({ data, context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { autorizarRankingKids } = await import("@/services/ranking-quest.server");
    return autorizarRankingKids({
      supabase: supabaseAdmin as never,
      userId: (context as { userId: string }).userId,
      studentId: data.studentId,
      autorizado: data.autorizado,
    });
  });

/** Escolhe a meta individual de treinos por mês (só acompanhamento: não dá ponto nem mexe no ranking). */
export const definirMetaFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data) =>
    z
      .object({
        studentId: z.string().uuid(),
        treinosPorMes: z.number().int().min(META_MINIMA).max(META_MAXIMA),
      })
      .parse(data),
  )
  .handler(async ({ data, context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { definirMetaDoUsuario } = await import("@/services/quest-evolucao.server");
    return definirMetaDoUsuario({
      supabase: supabaseAdmin as never,
      userId: (context as { userId: string }).userId,
      studentId: data.studentId,
      treinosPorMes: data.treinosPorMes,
    });
  });
