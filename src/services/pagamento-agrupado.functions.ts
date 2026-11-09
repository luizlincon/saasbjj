import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { LimitadorDeTentativas } from "@/lib/segunda-via";

// Cada geração cria um PIX no Asaas: limite por pessoa para ninguém encher a conta de cobranças.
const porPessoa = new LimitadorDeTentativas(8, 10 * 60_000);

/** Junta cobranças em aberto do titular (dele e dos dependentes) em UM PIX. O valor é recalculado no servidor. */
export const criarPagamentoAgrupadoFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ chargeIds: z.array(z.string().uuid()).min(2).max(10) }).parse(d))
  .handler(async ({ data, context }) => {
    if (!porPessoa.tentar(context.userId)) throw new Error("Muitas tentativas. Aguarde alguns minutos.");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { AsaasClient } = await import("@/lib/payments/asaas.server");
    const { carregarRegraAtraso } = await import("@/services/regra-atraso.server");
    const { brtParts } = await import("@/lib/brt");
    const { criarPagamentoAgrupado, ErroAgrupado } = await import("./pagamento-agrupado.server");
    try {
      return await criarPagamentoAgrupado({
        doUsuario: context.supabase,
        admin: supabaseAdmin,
        asaas: AsaasClient as never,
        userId: context.userId,
        chargeIds: data.chargeIds,
        hoje: brtParts(new Date()).todayISO,
        regra: await carregarRegraAtraso(supabaseAdmin as never),
      });
    } catch (e) {
      if (e instanceof ErroAgrupado) throw new Error(e.message);
      console.error("[agrupado] falha ao gerar:", e);
      throw new Error("Não consegui gerar o PIX único agora. Tente de novo, ou pague cada um separado.");
    }
  });

/** Cancela o PIX único (as cobranças voltam a poder ser pagas uma a uma, cada uma com o próprio PIX). */
export const cancelarPagamentoAgrupadoFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ grupoId: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    // Só o dono (regra de acesso do banco): quem não enxerga o grupo recebe "não encontrado".
    const { data: g } = await context.supabase.from("pagamentos_agrupados").select("id").eq("id", data.grupoId).maybeSingle();
    if (!g) throw new Error("Pagamento não encontrado.");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { AsaasClient } = await import("@/lib/payments/asaas.server");
    const { cancelarGrupo } = await import("./pagamento-agrupado.server");
    await cancelarGrupo(supabaseAdmin, AsaasClient as never, data.grupoId, "Cancelado pelo titular.");
    return { ok: true as const };
  });
