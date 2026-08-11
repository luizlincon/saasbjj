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
        // Se ASAAS_WEBHOOK_TOKEN estiver configurado, validar obrigatoriamente
        if (asaasToken && receivedToken !== asaasToken) {
          console.error("Webhook Unauthorized: Invalid Token");
          return new Response("Unauthorized", { status: 401 });
        }

        const { event, payment } = body;

        // 2. Registrar evento para auditoria e idempotência
        const { error: logErr } = await supabase.from("payment_events").insert({
          asaas_event_id: body.id,
          asaas_event: event,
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
            case "PAYMENT_DELETED":
            case "PAYMENT_REFUNDED":
              await handleCancellation(payment);
              break;
          }

          // Marcar como processado
          await supabase
            .from("payment_events")
            .update({ status: "processed", processed_at: new Date().toISOString() })
            .eq("asaas_event_id", body.id);

          return new Response("OK", { status: 200 });
        } catch (err: any) {
          console.error("Webhook Error:", err);
          await supabase
            .from("payment_events")
            .update({ 
              status: "failed", 
              error_message: err.message,
              processed_at: new Date().toISOString()
            })
            .eq("asaas_event_id", body.id);
          
          return new Response("Error processing webhook", { status: 500 });
        }
      },
    },
  },
});

async function handlePayment(payment: any) {
  // Atualizar a cobrança local
  const { data: charge, error: chargeErr } = await supabase
    .from("charges")
    .update({
      status: "pago",
      paid_at: new Date().toISOString(),
      paid_amount: Number(payment.value),
    })
    .eq("asaas_payment_id", payment.id)
    .select("student_id, enrollment_id")
    .single();

  if (chargeErr) throw chargeErr;

  // Se o aluno era 'inativo' (pré-matrícula), ativa agora
  if (charge?.student_id) {
    const { data: student } = await supabase
      .from("students")
      .select("status")
      .eq("id", charge.student_id)
      .single();

    if (student?.status === "inativo") {
      await supabase
        .from("students")
        .update({ status: "ativo" })
        .eq("id", charge.student_id);
    }

    // Ativar matrícula
    if (charge?.enrollment_id) {
      await supabase
        .from("enrollments")
        .update({ 
          status: "ativa",
          activated_at: new Date().toISOString()
        })
        .eq("id", charge.enrollment_id);
    }
  }
}

async function handleOverdue(payment: any) {
  const { error } = await supabase
    .from("charges")
    .update({ status: "vencido" })
    .eq("asaas_payment_id", payment.id);

  if (error) throw error;
}

async function handleCancellation(payment: any) {
  await supabase
    .from("charges")
    .update({ status: "cancelado" })
    .eq("asaas_payment_id", payment.id);
}
