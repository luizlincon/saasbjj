import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { BELTS, type Belt } from "@/lib/checkmat";
import { GRAU_MAXIMO } from "@/lib/graduacao/lote";

const FAIXAS = BELTS.map((b) => b.value) as [Belt, ...Belt[]];

/**
 * FlowFight Quest, graduação (Fase 4): quem está com o ciclo de 4 meses fechado, esperando avaliação. Só quem tem a permissão `graduar`
 * (administração sempre; professor só com ela ligada em Colaboradores). Nenhum valor de cobrança sai daqui.
 */
export const prontosParaAvaliarFn = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { exigirPermissaoDoUsuario } = await import("@/services/permissoes.server");
    await exigirPermissaoDoUsuario(
      supabaseAdmin as never,
      (context as { userId: string }).userId,
      "graduar",
    );
    const { prontosParaAvaliar } = await import("@/services/graduacao-quest.server");
    const { lerParametros } = await import("@/services/quest-parametros.server");
    const parametros = await lerParametros(supabaseAdmin as never);
    return prontosParaAvaliar({ supabase: supabaseAdmin as never, mesesPorCiclo: parametros.mesesPorCiclo });
  });

/** O professor confirma o próximo grau ou a próxima faixa de UM aluno (nunca automático; ver `confirmarGraduacao`). */
export const confirmarGraduacaoFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data) =>
    z
      .object({
        studentId: z.string().uuid(),
        esperado: z.object({
          faixa: z.enum(FAIXAS),
          grau: z.number().int().min(0).max(GRAU_MAXIMO),
        }),
      })
      .parse(data),
  )
  .handler(async ({ data, context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { exigirPermissaoDoUsuario } = await import("@/services/permissoes.server");
    const userId = await exigirPermissaoDoUsuario(
      supabaseAdmin as never,
      (context as { userId: string }).userId,
      "graduar",
    );
    const { confirmarGraduacao } = await import("@/services/graduacao-quest.server");
    return confirmarGraduacao({
      supabase: supabaseAdmin as never,
      studentId: data.studentId,
      esperado: data.esperado,
      userId,
    });
  });
