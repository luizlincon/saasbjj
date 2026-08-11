import { createFileRoute } from "@tanstack/react-router";
import { supabase } from "@/integrations/supabase/client";

export const Route = createFileRoute("/api/public/asaas-webhook")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const body = await request.json();
        const asaasToken = process.env["ASAAS_WEBHOOK_TOKEN"];
        const receivedToken = request.headers.get("asaas-access-token");

        // 1. Validação de segurança básica (Token fixo do Asaas)
        if (asaasToken && receivedToken !== asaasToken) {
          return new Response("Unauthorized", { status: 401 });
        }

        const { event, payment } = body;

        // 2. Registrar evento para auditoria e idempotência
        const { error: logErr } = await supabase.from("payment_events").insert({
          asaas_event: event,
          asaas_event_id: body.id,
          payload: body,
          status: "pending",
        });

        if (logErr && logErr.code === "23505") {
          return new Response("Already processed", { status: 200 });
        }

        // 3. Processar eventos
        try {
          switch (event) {
            case "PAYMENT_RECEIVED":
            case "PAYMENT_CONFIRMED":
              await handlePayment(payment);
              break;
            case "PAYMENT_OVERDUE":
              await handleOverdue(payment);
              break;
          }

          // Marcar como processado
          await supabase
            .from("payment_events")
            .update({ status: "processed" })
            .eq("asaas_event_id", body.id);

          return new Response("OK", { status: 200 });
        } catch (err: any) {
          await supabase
            .from("payment_events")
            .update({ status: "failed", error_message: err.message })
            .eq("asaas_event_id", body.id);
          
          return new Response("Error processing webhook", { status: 500 });
        }
      },
    },
  },
});

async function handlePayment(payment: any) {
  // Atualizar a cobrança local
  const { error } = await supabase
    .from("charges")
    .update({
      status: "pago",
      paid_at: new Date().toISOString(),
      paid_amount: Number(payment.value),
    })
    .eq("asaas_payment_id", payment.id);

  if (error) throw error;
}

async function handleOverdue(payment: any) {
  // O trigger sync_student_status no banco cuidará de mudar o aluno para 'inadimplente'
  const { error } = await supabase
    .from("charges")
    .update({ status: "vencido" })
    .eq("asaas_payment_id", payment.id);

  if (error) throw error;
}
