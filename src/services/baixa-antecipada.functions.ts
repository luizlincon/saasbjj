import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { FORMAS_BAIXA } from "@/services/baixa-manual.server";

/** Só administração (`admin` ou `admin_master`), checado com o cliente de serviço em toda chamada: mexe no financeiro e no Asaas. */
async function exigirAdministracao(userId: string | undefined) {
  if (!userId) throw new Error("Não autenticado.");
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const admin = supabaseAdmin as any;
  const { data } = await admin
    .from("user_roles")
    .select("role")
    .eq("user_id", userId)
    .in("role", ["admin", "admin_master"])
    .limit(1)
    .maybeSingle();
  if (!data) throw new Error("Acesso negado: somente administradores dão baixa em mensalidades.");
  return admin;
}

const mesesSchema = z.number().int().min(1).max(12);

/** Mostra quais meses seriam baixados (sem gravar nada). */
export const previaBaixaMesesFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ enrollmentId: z.string().uuid(), meses: mesesSchema }).parse(d))
  .handler(async ({ data, context }) => {
    const admin = await exigirAdministracao((context as { userId?: string }).userId);
    const { montarPrevia } = await import("./baixa-antecipada.server");
    const { BaixaAntecipadaError } = await import("@/lib/baixa-antecipada");
    try {
      const p = await montarPrevia(admin, data.enrollmentId, data.meses);
      return {
        plano: p.matricula.plano,
        valorMensal: p.matricula.valorMensal,
        alvos: p.alvos,
        cortadosPeloFim: p.cortadosPeloFim,
        total: p.total,
        assinatura: p.assinatura,
      };
    } catch (e) {
      if (e instanceof BaixaAntecipadaError) throw new Error(e.message);
      console.error("[baixa-antecipada] previa", e);
      throw new Error("Não foi possível montar a lista de meses agora. Tente de novo.");
    }
  });

/** Dá baixa nos meses (6 ou 12 de uma vez). Cada mês é independente: o resultado diz o que ficou feito e o que falhou. */
export const baixarMesesFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z
      .object({
        enrollmentId: z.string().uuid(),
        meses: mesesSchema,
        forma: z.enum(FORMAS_BAIXA),
        pagoEm: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
        assinatura: z.string().min(1).max(2000),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    const usuarioId = (context as { userId?: string }).userId;
    const admin = await exigirAdministracao(usuarioId);
    const { AsaasClient } = await import("@/lib/payments/asaas.server");
    const { brtParts } = await import("@/lib/brt");
    const { activateEnrollmentAfterPayment } = await import("@/services/enrollment-activation.server");
    const { baixarMesesAntecipado } = await import("./baixa-antecipada.server");
    const { BaixaAntecipadaError } = await import("@/lib/baixa-antecipada");
    const hoje = brtParts(new Date()).todayISO;
    const pagoEm = data.pagoEm ?? hoje;
    if (pagoEm > hoje) throw new Error("A data do recebimento não pode ser futura.");
    try {
      return await baixarMesesAntecipado(
        { enrollmentId: data.enrollmentId, meses: data.meses, forma: data.forma, pagoEm, usuarioId: usuarioId!, assinatura: data.assinatura },
        { supabase: admin, asaas: AsaasClient as never, ativar: activateEnrollmentAfterPayment },
      );
    } catch (e) {
      if (e instanceof BaixaAntecipadaError) throw new Error(e.message);
      console.error("[baixa-antecipada]", e);
      throw new Error("Não foi possível concluir agora. Confira as mensalidades na ficha antes de repetir.");
    }
  });
