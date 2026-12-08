import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

/** Só administração (`admin`/`admin_master`), checado com o cliente de serviço em toda chamada. */
async function exigirAdministracao(userId: string | undefined) {
  if (!userId) throw new Error("Sem permissão");
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { ehAdministracao } = await import("@/services/permissoes.server");
  if (!(await ehAdministracao(supabaseAdmin as any, userId))) throw new Error("Só a administração pode dar desconto.");
  return supabaseAdmin as any;
}

async function protegido<T>(fn: () => Promise<T>): Promise<T> {
  const { DescontoError } = await import("./desconto-matricula.server");
  try {
    return await fn();
  } catch (e) {
    if (e instanceof DescontoError) throw new Error(e.message);
    console.error("[desconto]", e);
    throw new Error("Não foi possível concluir agora. Tente de novo.");
  }
}

export const descontoDaMatriculaFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ matriculaId: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    const admin = await exigirAdministracao((context as { userId?: string }).userId);
    const { lerDescontoDaMatricula } = await import("./desconto-matricula.server");
    return protegido(() => lerDescontoDaMatricula(admin, data.matriculaId));
  });

export const aplicarDescontoFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z
      .object({
        matriculaId: z.string().uuid(),
        modo: z.enum(["valor", "percentual"]),
        quantia: z.number().min(0).max(100000),
        motivo: z.string().max(200).nullable(),
        recriarEmAberto: z.boolean(),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    const ator = (context as { userId?: string }).userId;
    const admin = await exigirAdministracao(ator);
    const { AsaasClient } = await import("@/lib/payments/asaas.server");
    const { aplicarDesconto } = await import("./desconto-matricula.server");
    return protegido(() => aplicarDesconto(admin, AsaasClient as any, { ator: ator!, ...data }));
  });
