import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

/**
 * Concede uma medalha a um aluno (ex.: participação em evento). Só a administração (`admin`/`admin_master`); a gravação usa o cliente
 * de serviço DEPOIS da checagem de papel, porque as conquistas só se escrevem pelo servidor (o GÁS de recompensa passa por aqui).
 */
export const concederMedalhaFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data) =>
    z.object({ studentId: z.string().uuid(), medalhaId: z.string().uuid() }).parse(data),
  )
  .handler(async ({ data, context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { ehAdministracao } = await import("@/services/permissoes.server");
    const userId = (context as { userId: string }).userId;
    if (!(await ehAdministracao(supabaseAdmin as never, userId))) throw new Error("Sem permissão");
    const { concederMedalhaManual } = await import("@/services/quest-medalhas.server");
    return concederMedalhaManual({
      supabase: supabaseAdmin as never,
      studentId: data.studentId,
      medalhaId: data.medalhaId,
      concedidaPor: userId,
    });
  });
