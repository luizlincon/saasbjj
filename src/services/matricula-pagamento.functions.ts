import { createServerFn } from "@tanstack/react-start";
import { getRequest } from "@tanstack/react-start/server";
import { z } from "zod";
import { LimitadorDeTentativas } from "@/lib/segunda-via";

// A tela consulta a cada 4 s (≈150 por 10 min): o limite é folgado, só impede martelar o banco em série.
const consultaPorIp = new LimitadorDeTentativas(400, 10 * 60_000);
const ipDaRequisicao = () => {
  const h = getRequest()?.headers;
  return (h?.get("x-forwarded-for")?.split(",")[0] ?? h?.get("x-real-ip") ?? "desconhecido").trim();
};

/**
 * Consulta pública do pagamento da matrícula (a tela `/matricula` repete a cada poucos segundos).
 * Sem login de propósito: ver `matricula-pagamento.server.ts`.
 */
export const consultarPagamentoMatriculaFn = createServerFn({ method: "POST" })
  .inputValidator((data) => z.object({ paymentId: z.string().max(80).optional(), authorizationId: z.string().max(80).optional() }).parse(data))
  .handler(async ({ data }) => {
    if (!consultaPorIp.tentar(ipDaRequisicao())) throw new Error("Muitas consultas. Aguarde alguns minutos.");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { consultarPagamentoMatricula, consultarPagamentoPorAutorizacao } = await import("./matricula-pagamento.server");
    if (data.authorizationId) {
      return consultarPagamentoPorAutorizacao({ supabase: supabaseAdmin, authorizationId: data.authorizationId });
    }
    return consultarPagamentoMatricula({ supabase: supabaseAdmin, paymentId: data.paymentId ?? "" });
  });
