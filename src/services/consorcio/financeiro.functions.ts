import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { FORMAS_BAIXA_CONSORCIO } from "./financeiro.server";

/** Só administração (admin e admin master). Devolve o id do usuário. */
async function exigirAdmin(context: unknown, admin: any): Promise<string> {
  const userId = (context as { userId?: string }).userId;
  if (!userId) throw new Error("Não autenticado.");
  const { data: papel } = await admin
    .from("user_roles")
    .select("role")
    .eq("user_id", userId)
    .in("role", ["admin", "admin_master"])
    .limit(1)
    .maybeSingle();
  if (!papel) throw new Error("Acesso negado: somente a administração.");
  return userId;
}

async function contexto(context: unknown) {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { AsaasClient } = await import("@/lib/payments/asaas.server");
  const { camposAsaas } = await import("@/lib/atraso");
  const { carregarRegraAtraso } = await import("@/services/regra-atraso.server");
  const { brtParts } = await import("@/lib/brt");
  const admin: any = supabaseAdmin;
  const usuarioId = await exigirAdmin(context, admin);
  return {
    usuarioId,
    hoje: brtParts(new Date()).todayISO,
    deps: {
      supabase: admin,
      asaas: AsaasClient as never,
      camposAtraso: async () => camposAsaas(await carregarRegraAtraso(admin)),
    },
  };
}

const idMembro = z.object({ memberId: z.string().uuid() });

/** Gera as 10 parcelas de uma cota recém-criada (ou que ainda não tem). Seguro repetir. */
export const gerarParcelasDaCotaFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => idMembro.parse(d))
  .handler(async ({ data, context }) => {
    const { deps } = await contexto(context);
    const { gerarParcelasDaCota } = await import("./financeiro.server");
    return gerarParcelasDaCota(deps, data.memberId);
  });

export const cobrarParcelaFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ installmentId: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    const { deps, hoje } = await contexto(context);
    const { cobrarParcela } = await import("./financeiro.server");
    return { resultado: await cobrarParcela(deps, data.installmentId, hoje) };
  });

export const baixarParcelaFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z
      .object({
        installmentId: z.string().uuid(),
        forma: z.enum(FORMAS_BAIXA_CONSORCIO),
        pagoEm: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
        nota: z.string().max(300).nullish(),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    // Data de pagamento no futuro mudaria quem está apto num sorteio: não aceita.
    const hoje = new Date().toLocaleDateString("sv-SE", { timeZone: "America/Sao_Paulo" });
    if (data.pagoEm > hoje) throw new Error("A data do pagamento não pode ser no futuro.");
    const { deps, usuarioId } = await contexto(context);
    const { baixarParcelaManual } = await import("./financeiro.server");
    return baixarParcelaManual(deps, {
      installmentId: data.installmentId, forma: data.forma, pagoEm: data.pagoEm, usuarioId, nota: data.nota ?? null,
    });
  });

export const desistirDaCotaFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => idMembro.extend({ nota: z.string().max(300).nullish() }).parse(d))
  .handler(async ({ data, context }) => {
    const { deps, usuarioId, hoje } = await contexto(context);
    const { desistirDaCota } = await import("./financeiro.server");
    return desistirDaCota(deps, { memberId: data.memberId, hoje, usuarioId, nota: data.nota ?? null });
  });

export const registrarDevolucaoFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z.object({ withdrawalId: z.string().uuid(), status: z.enum(["devolvido", "dispensado"]), nota: z.string().max(300).nullish() }).parse(d),
  )
  .handler(async ({ data, context }) => {
    const { deps, usuarioId } = await contexto(context);
    const { registrarDevolucao } = await import("./financeiro.server");
    await registrarDevolucao(deps, { withdrawalId: data.withdrawalId, status: data.status, usuarioId, nota: data.nota ?? null });
    return { ok: true };
  });
