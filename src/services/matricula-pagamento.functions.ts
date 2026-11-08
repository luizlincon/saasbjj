import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

/**
 * Consulta pública do pagamento da matrícula (a tela `/matricula` repete a cada poucos segundos).
 * Sem login de propósito: ver `matricula-pagamento.server.ts`.
 */
export const consultarPagamentoMatriculaFn = createServerFn({ method: "POST" })
  .inputValidator((data) => z.object({ paymentId: z.string().max(80).optional(), authorizationId: z.string().max(80).optional() }).parse(data))
  .handler(async ({ data }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { consultarPagamentoMatricula, consultarPagamentoPorAutorizacao } = await import("./matricula-pagamento.server");
    if (data.authorizationId) {
      return consultarPagamentoPorAutorizacao({ supabase: supabaseAdmin, authorizationId: data.authorizationId });
    }
    return consultarPagamentoMatricula({ supabase: supabaseAdmin, paymentId: data.paymentId ?? "" });
  });
