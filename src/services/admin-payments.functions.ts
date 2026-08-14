import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { AsaasClient } from "@/lib/payments/asaas.server";

const receivePaymentSchema = z.object({
  chargeId: z.string(),
  paymentMethod: z.enum(["dinheiro", "debito", "transferencia", "pix"]),
});

export const receivePaymentManually = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data) => receivePaymentSchema.parse(data))
  .handler(async ({ data, context }) => {
    const admin: any = supabaseAdmin;
    const adminUserId = (context as any).userId;

    if (!adminUserId) {
      throw new Error("Não autenticado.");
    }

    // 1. Validar Role
    const { data: role } = await admin
      .from("user_roles")
      .select("role")
      .eq("user_id", adminUserId)
      .in("role", ["admin", "admin_master"])
      .maybeSingle();

    if (!role) {
      throw new Error("Acesso negado: Somente administradores podem registrar recebimentos manuais.");
    }

    // 2. Buscar cobrança no banco (Servidor é a autoridade)
    const { data: charge, error: chargeErr } = await admin
      .from("charges")
      .select("id, amount, status, asaas_payment_id, student_id, enrollment_id")
      .eq("id", data.chargeId)
      .maybeSingle();

    if (chargeErr || !charge) {
      throw new Error("Cobrança não encontrada.");
    }

    // 3. Validar Status e Elegibilidade
    if (charge.status === "pago") {
      throw new Error("Esta cobrança já foi recebida.");
    }

    if (charge.status === "cancelado") {
      throw new Error("Não é possível receber uma cobrança cancelada.");
    }

    // Se não houver asaas_payment_id (ex: falha na integração ou teste),
    // marcamos apenas localmente e ativamos se for a primeira.
    if (!charge.asaas_payment_id) {
      console.warn(`Cobrança ${charge.id} sem asaas_payment_id. Processando recebimento local apenas.`);
    }

    try {
      // 4. Chamar Asaas receiveInCash (somente se existir vínculo)
      if (charge.asaas_payment_id) {
        const now = new Date().toISOString().split("T")[0];
        await AsaasClient.receiveInCash(charge.asaas_payment_id, {
          paymentDate: now!,
          value: Number(charge.amount),
          notifyCustomer: true,
        });
      } else {
        // Ativação imediata para pagamentos sem vínculo Asaas (Fluxo de Fallback)
        const { activateEnrollmentAfterPayment } = await import("./enrollment-activation.server");
        await activateEnrollmentAfterPayment(charge.id);
      }

      // 5. Registrar Auditoria Interna (antes do webhook processar)
      // O webhook PAYMENT_RECEIVED fará o update oficial do status para 'pago'
      await admin.from("charges").update({
        payment_method: data.paymentMethod,
        payment_log: {
          manual_receipt_by: adminUserId,
          received_at: new Date().toISOString(),
          informed_method: data.paymentMethod,
          asaas_payment_id: charge.asaas_payment_id
        }
      }).eq("id", charge.id);

      return { success: true };
    } catch (err: any) {
      console.error("Erro ao registrar recebimento manual no Asaas:", err);
      throw new Error(`Falha no Asaas: ${err.message}`);
    }
  });
