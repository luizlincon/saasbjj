import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { BELTS, type Belt } from "@/lib/checkmat";
import { GRAU_MAXIMO, LIMITE_ALUNOS_GRADUACAO } from "@/lib/graduacao/lote";

const FAIXAS = BELTS.map((b) => b.value) as [Belt, ...Belt[]];

/**
 * Gradua vários alunos de uma vez. Só a administração (`admin`/`admin_master` em `user_roles`), como a tela
 * `/graduacao`; quem concedeu fica em `graduations.awarded_by`. A gravação usa o cliente de serviço DEPOIS da checagem
 * de papel, porque a RLS de `students` só deixa a administração escrever e o desfazer em `graduations` também.
 */
export const graduarEmLoteFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data) =>
    z
      .object({
        linhas: z
          .array(
            z.object({
              studentId: z.string().uuid(),
              belt: z.enum(FAIXAS),
              degree: z.number().int().min(0).max(GRAU_MAXIMO),
            }),
          )
          .min(1)
          .max(LIMITE_ALUNOS_GRADUACAO),
        dataISO: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
        permitirRetrocesso: z.boolean(),
      })
      .parse(data),
  )
  .handler(async ({ data, context }) => {
    const { graduarEmLote, podeGraduar } = await import("./graduacao-lote.server");
    if (!(await podeGraduar(context.supabase, context.userId))) throw new Error("Sem permissão");

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    return graduarEmLote({
      supabase: supabaseAdmin,
      linhas: data.linhas,
      dataISO: data.dataISO,
      awardedBy: context.userId,
      permitirRetrocesso: data.permitirRetrocesso,
    });
  });
