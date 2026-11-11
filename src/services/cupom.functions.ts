import { createServerFn } from "@tanstack/react-start";
import { getRequest } from "@tanstack/react-start/server";
import { z } from "zod";
import { LimitadorDeTentativas } from "@/lib/segunda-via";

// Tela pública: sem limite, qualquer pessoa descobriria códigos por tentativa.
const porIp = new LimitadorDeTentativas(12, 10 * 60_000);

function ipDaRequisicao(): string {
  const h = getRequest()?.headers;
  return (h?.get("x-forwarded-for")?.split(",")[0] ?? h?.get("x-real-ip") ?? "desconhecido").trim();
}

/**
 * Confere o cupom na matrícula e diz quanto fica a 1ª cobrança. Só informa; quem de fato desconta (e reserva) é o checkout, que
 * recalcula tudo no servidor.
 */
export const validarCupomFn = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) =>
    z
      .object({
        codigo: z.string().max(40),
        planId: z.string().max(64),
        cycle: z.enum(["mensal", "semestral", "anual"]),
        dueDay: z.number().int().min(1).max(31),
        cpf: z.string().max(20).optional(),
      })
      .parse(d),
  )
  .handler(async ({ data }) => {
    if (!porIp.tentar(ipDaRequisicao())) return { ok: false as const, erro: "Muitas tentativas. Aguarde alguns minutos." };
    const { supabase } = await import("@/integrations/supabase/client");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { planoDeEntrada, MENSAGEM_CUPOM_SO_TAXA } = await import("@/lib/billing");
    const { brtParts } = await import("@/lib/brt");
    const { consultarCupom } = await import("./cupom.server");

    const { data: preco } = await supabase.from("plan_prices").select("monthly_amount").eq("plan_id", data.planId).eq("cycle", data.cycle).maybeSingle();
    const mensalidade = Number(preco?.monthly_amount);
    if (!mensalidade) return { ok: false as const, erro: "Escolha um plano para usar o cupom." };
    const entrada = planoDeEntrada(data.dueDay, brtParts(new Date()).todayISO);
    if (entrada.soTaxa) return { ok: false as const, erro: MENSAGEM_CUPOM_SO_TAXA };
    const taxa = entrada.taxa;
    return consultarCupom(supabaseAdmin, { codigo: data.codigo, mensalidade, taxa, hoje: brtParts(new Date()).todayISO, cpf: data.cpf ?? null });
  });
