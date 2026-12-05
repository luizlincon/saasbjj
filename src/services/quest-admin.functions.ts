import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

/**
 * Ajuste manual de GÁS (só administração; `admin`/`admin_master`). A gravação usa o cliente de serviço DEPOIS da checagem de papel, porque o
 * extrato de GÁS só se escreve pelo servidor. Motivo obrigatório, limite de 1000 por ajuste, saldo nunca negativo, tudo na auditoria.
 */
export const ajustarGasFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data) =>
    z
      .object({
        studentId: z.string().uuid(),
        quantidade: z.number().int().min(-1000).max(1000),
        motivo: z.string().max(400),
      })
      .parse(data),
  )
  .handler(async ({ data, context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { ehAdministracao } = await import("@/services/permissoes.server");
    const ator = (context as { userId: string }).userId;
    if (!(await ehAdministracao(supabaseAdmin as never, ator))) throw new Error("Sem permissão");
    const { ajustarGas } = await import("@/services/quest-admin.server");
    return ajustarGas({
      supabase: supabaseAdmin as never,
      ator,
      studentId: data.studentId,
      quantidade: data.quantidade,
      motivo: data.motivo,
    });
  });
