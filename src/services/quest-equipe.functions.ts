import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

/**
 * Painel da equipe no FlowFight Quest (Fase 9): só quem tem a permissão "Ver alunos" (administração sempre; professor só com ela ligada em
 * Colaboradores). É leitura pura e nunca devolve valores financeiros.
 */
export const buscarAlunosDaEquipeFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data) => z.object({ busca: z.string().max(80) }).parse(data))
  .handler(async ({ data, context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { exigirPermissaoDoUsuario } = await import("@/services/permissoes.server");
    await exigirPermissaoDoUsuario(
      supabaseAdmin as never,
      (context as { userId: string }).userId,
      "alunos_ver",
    );
    const { buscarAlunosDaEquipe } = await import("@/services/acompanhar-aluno.server");
    return buscarAlunosDaEquipe(supabaseAdmin as never, data.busca);
  });

export const acompanharAlunoFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data) => z.object({ studentId: z.string().uuid() }).parse(data))
  .handler(async ({ data, context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { exigirPermissaoDoUsuario } = await import("@/services/permissoes.server");
    await exigirPermissaoDoUsuario(
      supabaseAdmin as never,
      (context as { userId: string }).userId,
      "alunos_ver",
    );
    const { lerParametros } = await import("@/services/quest-parametros.server");
    const parametros = await lerParametros(supabaseAdmin as never);
    const { acompanharAluno } = await import("@/services/acompanhar-aluno.server");
    return acompanharAluno({
      supabase: supabaseAdmin as never,
      studentId: data.studentId,
      mesesPorCiclo: parametros.mesesPorCiclo,
      gasPorPresenca: parametros.gasPorPresenca,
    });
  });
