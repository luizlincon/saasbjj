import { createServerFn } from "@tanstack/react-start";
import { getRequest } from "@tanstack/react-start/server";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { LimitadorDeTentativas } from "@/lib/segunda-via";
import { luhnValido } from "@/lib/cartao";

// Cada tentativa fala com o Asaas: limite por pessoa (também barra quem testa números de cartão).
const porPessoa = new LimitadorDeTentativas(5, 10 * 60_000);

function ipDaRequisicao(): string {
  const h = getRequest()?.headers;
  return (h?.get("x-forwarded-for")?.split(",")[0] ?? h?.get("x-real-ip") ?? "desconhecido").trim();
}

/** Troca o cartão salvo da matrícula (as próximas mensalidades saem no novo). O número nunca é gravado nem registrado. */
export const trocarCartaoFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z
      .object({
        matriculaId: z.string().uuid(),
        cartao: z.object({
          holderName: z.string().min(3).max(80),
          number: z.string().regex(/^\d{13,19}$/),
          expiryMonth: z.string().regex(/^(0[1-9]|1[0-2])$/),
          expiryYear: z.string().regex(/^20\d{2}$/),
          ccv: z.string().regex(/^\d{3,4}$/),
          postalCode: z.string().regex(/^\d{8}$/),
          addressNumber: z.string().min(1).max(10),
        }),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    if (!porPessoa.tentar(context.userId)) throw new Error("Muitas tentativas. Aguarde alguns minutos.");
    if (!luhnValido(data.cartao.number)) throw new Error("O número do cartão parece errado. Confira os dígitos.");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { AsaasClient } = await import("@/lib/payments/asaas.server");
    const { trocarCartaoDaMatricula, CartaoNegadoError, CartaoRecusadoError } = await import("./cartao.server");
    try {
      return await trocarCartaoDaMatricula(supabaseAdmin, {
        userId: context.userId,
        matriculaId: data.matriculaId,
        cartao: data.cartao,
        remoteIp: ipDaRequisicao(),
        asaas: AsaasClient,
      });
    } catch (e) {
      if (e instanceof CartaoNegadoError || e instanceof CartaoRecusadoError) throw new Error(e.message);
      console.error("[cartao] falha ao trocar:", (e as Error).message);
      throw new Error("Não consegui guardar o cartão agora. Tente de novo em instantes.");
    }
  });
