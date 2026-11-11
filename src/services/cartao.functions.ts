import { createServerFn } from "@tanstack/react-start";
import { getRequest } from "@tanstack/react-start/server";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { LimitadorDeTentativas } from "@/lib/segunda-via";
import { luhnValido } from "@/lib/cartao";

// Cada tentativa fala com o Asaas: limite por pessoa (também barra quem testa números de cartão).
const porPessoa = new LimitadorDeTentativas(5, 10 * 60_000);
const porIp = new LimitadorDeTentativas(10, 30 * 60_000);
const mudancasPorPessoa = new LimitadorDeTentativas(10, 10 * 60_000);

function ipDaRequisicao(): string {
  const h = getRequest()?.headers;
  return (h?.get("x-forwarded-for")?.split(",")[0] ?? h?.get("x-real-ip") ?? "desconhecida").trim();
}

const cartaoSchema = z.object({
  holderName: z.string().min(3).max(80),
  number: z.string().regex(/^\d{13,19}$/),
  expiryMonth: z.string().regex(/^(0[1-9]|1[0-2])$/),
  expiryYear: z.string().regex(/^20\d{2}$/),
  ccv: z.string().regex(/^\d{3,4}$/),
  postalCode: z.string().regex(/^\d{8}$/),
  addressNumber: z.string().min(1).max(10),
});

/** Matrículas em que a pessoa logada é a PAGADORA, com a forma de pagamento de cada uma. Nunca traz token nem IP. */
export const formasDePagamentoFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { listarFormasDoPagador } = await import("./forma-pagamento.server");
    return listarFormasDoPagador(supabaseAdmin, context.userId);
  });

/** Guarda um cartão novo (trocar, cadastrar depois de uma recusa ou mudar do PIX). O número nunca é gravado nem registrado. */
export const trocarCartaoFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ matriculaId: z.string().uuid(), cartao: cartaoSchema, cobrarEmAberto: z.boolean().optional() }).parse(d))
  .handler(async ({ data, context }) => {
    const ip = ipDaRequisicao();
    if (!porPessoa.tentar(context.userId) || !porIp.tentar(ip)) throw new Error("Muitas tentativas. Aguarde alguns minutos.");
    if (!luhnValido(data.cartao.number)) throw new Error("O número do cartão parece errado. Confira os dígitos.");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { AsaasClient } = await import("@/lib/payments/asaas.server");
    const { activateEnrollmentAfterPayment } = await import("./enrollment-activation.server");
    const { CartaoRecusadoError } = await import("./cartao.server");
    const { trocarCartaoDaMatricula, FormaPagamentoError } = await import("./forma-pagamento.server");
    try {
      return await trocarCartaoDaMatricula(supabaseAdmin, {
        userId: context.userId,
        matriculaId: data.matriculaId,
        cartao: data.cartao,
        remoteIp: ip,
        cobrarEmAberto: data.cobrarEmAberto === true,
        asaas: AsaasClient,
        aoPagar: (id) => activateEnrollmentAfterPayment(id),
      });
    } catch (e) {
      if (e instanceof FormaPagamentoError || e instanceof CartaoRecusadoError) throw new Error(e.message);
      console.error("[cartao] falha ao trocar:", (e as Error).message.slice(0, 200));
      throw new Error("Não consegui guardar o cartão agora. Tente de novo em instantes.");
    }
  });

/** Passa a matrícula do cartão para PIX (as próximas mensalidades saem com QR Code). */
export const mudarParaPixFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ matriculaId: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    if (!mudancasPorPessoa.tentar(context.userId)) throw new Error("Muitas tentativas. Aguarde alguns minutos.");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { AsaasClient } = await import("@/lib/payments/asaas.server");
    const { mudarParaPix, FormaPagamentoError } = await import("./forma-pagamento.server");
    try {
      return await mudarParaPix(supabaseAdmin, { userId: context.userId, matriculaId: data.matriculaId, asaas: AsaasClient });
    } catch (e) {
      if (e instanceof FormaPagamentoError) throw new Error(e.message);
      console.error("[cartao] falha ao mudar para PIX:", (e as Error).message.slice(0, 200));
      throw new Error("Não consegui mudar para PIX agora. Tente de novo em instantes.");
    }
  });

/** Ficha do aluno (só administração): forma de pagamento de cada matrícula dele. */
export const formasDoAlunoAdminFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ studentId: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { formasDoAlunoParaAdmin, FormaPagamentoError } = await import("./forma-pagamento.server");
    try {
      return await formasDoAlunoParaAdmin(supabaseAdmin, context.userId, data.studentId);
    } catch (e) {
      if (e instanceof FormaPagamentoError) throw new Error(e.message);
      throw new Error("Não consegui carregar a forma de pagamento.");
    }
  });

/**
 * Passa a matrícula para PIX Automático: devolve o QR Code que o pagador paga (a próxima mensalidade) e, no mesmo passo,
 * autoriza os débitos mensais no banco. Só o pagador ou a administração (conferido no serviço).
 */
export const iniciarPixAutomaticoFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ matriculaId: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    if (!mudancasPorPessoa.tentar(context.userId)) throw new Error("Muitas tentativas. Aguarde alguns minutos.");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { AsaasClient } = await import("@/lib/payments/asaas.server");
    const { iniciarPixAutomatico, FormaPagamentoError } = await import("./forma-pagamento.server");
    try {
      return await iniciarPixAutomatico(supabaseAdmin, { userId: context.userId, matriculaId: data.matriculaId, asaas: AsaasClient });
    } catch (e) {
      if (e instanceof FormaPagamentoError) throw new Error(e.message);
      console.error("[pix-automatico] falha ao iniciar:", (e as Error).message.slice(0, 300));
      throw new Error("O Asaas não aceitou criar o PIX Automático agora. Tente de novo em instantes.");
    }
  });

/** Paga só esta cobrança por PIX; a forma de pagamento da matrícula (ex.: cartão recorrente) continua a mesma no mês seguinte. */
export const pagarCobrancaComPixFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ chargeId: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    if (!mudancasPorPessoa.tentar(context.userId)) throw new Error("Muitas tentativas. Aguarde alguns minutos.");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { AsaasClient } = await import("@/lib/payments/asaas.server");
    const { pagarCobrancaComPix, FormaPagamentoError } = await import("./forma-pagamento.server");
    try {
      return await pagarCobrancaComPix(supabaseAdmin, { userId: context.userId, chargeId: data.chargeId, asaas: AsaasClient });
    } catch (e) {
      if (e instanceof FormaPagamentoError) throw new Error(e.message);
      console.error("[cartao] PIX só deste mês falhou:", (e as Error).message.slice(0, 200));
      throw new Error("Não consegui gerar o PIX desta cobrança agora. Tente de novo em instantes.");
    }
  });
