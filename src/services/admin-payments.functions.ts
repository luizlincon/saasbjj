import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { FORMAS_BAIXA } from "@/services/baixa-manual.server";

const receivePaymentSchema = z.object({
  chargeId: z.string().uuid(),
  paymentMethod: z.enum(FORMAS_BAIXA),
  /** Dia do recebimento (`YYYY-MM-DD`); vazio = hoje (Brasília). Não pode ser futuro. */
  paidOn: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional(),
});

/** Baixa manual de uma cobrança. Usada pelo Financeiro e pela ficha do aluno (mesma regra nos dois lugares). */
export const receivePaymentManually = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) => receivePaymentSchema.parse(data))
  .handler(async ({ data, context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { AsaasClient } = await import("@/lib/payments/asaas.server");
    const { brtParts } = await import("@/lib/brt");
    const { baixarCobrancaManual } = await import("@/services/baixa-manual.server");
    const { activateEnrollmentAfterPayment } = await import("@/services/enrollment-activation.server");
    const admin: any = supabaseAdmin;
    const userId = (context as any).userId as string | undefined;
    if (!userId) throw new Error("Não autenticado.");

    const { data: role } = await admin
      .from("user_roles")
      .select("role")
      .eq("user_id", userId)
      .in("role", ["admin", "admin_master"])
      .limit(1)
      .maybeSingle();
    if (!role) throw new Error("Acesso negado: somente administradores registram recebimentos manuais.");

    const hoje = brtParts(new Date()).todayISO;
    const pagoEm = data.paidOn ?? hoje;
    if (pagoEm > hoje) throw new Error("A data do recebimento não pode ser futura.");

    await baixarCobrancaManual(
      { chargeId: data.chargeId, forma: data.paymentMethod, pagoEm, usuarioId: userId },
      { supabase: admin, asaas: AsaasClient, ativar: activateEnrollmentAfterPayment },
    );
    return { success: true };
  });
