import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/api/public/asaas-webhook")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const asaasToken = process.env["ASAAS_WEBHOOK_TOKEN"];
        const receivedToken = request.headers.get("asaas-access-token");

        // 1. Validação de segurança (token fixo do Asaas). Sem token configurado o webhook FICA FECHADO:
        // antes, token vazio liberava qualquer requisição e permitia marcar cobrança como paga por fora.
        if (!asaasToken) {
          console.error("Webhook recusado: ASAAS_WEBHOOK_TOKEN não configurado");
          return new Response("Webhook not configured", { status: 503 });
        }
        if (receivedToken !== asaasToken) {
          console.error("Webhook Unauthorized: Invalid Token");
          return new Response("Unauthorized", { status: 401 });
        }

        let body: any;
        try {
          body = await request.json();
        } catch {
          return new Response("Invalid JSON", { status: 400 });
        }
        if (!body || typeof body !== "object" || !body.event) {
          return new Response("Ignored", { status: 200 });
        }

        const { event, payment } = body;

        let supabaseAdmin: any;
        try {
          ({ supabaseAdmin } = await import("@/integrations/supabase/client.server"));
        } catch (err) {
          console.error("Webhook: admin client unavailable:", err);
          return new Response("Service unavailable", { status: 503 });
        }

        // 2. Registrar evento para auditoria e idempotência
        const { error: logErr } = await supabaseAdmin.from("payment_events").insert({
          asaas_event_id: body.id,
          asaas_event: event,
          payload: body,
          status: "pending",
        });

        if (logErr) {
          if (logErr.code === "23505") {
            return new Response("Already processed", { status: 200 });
          }
          console.error("Webhook log insert failed:", logErr);
        }

        // 3. Processar eventos
        try {
          switch (event) {
            case "PAYMENT_RECEIVED":
            case "PAYMENT_CONFIRMED":
              await handlePayment(supabaseAdmin, payment);
              break;
            case "PAYMENT_OVERDUE":
              await handleOverdue(supabaseAdmin, payment);
              break;
            case "PAYMENT_DELETED":
            case "PAYMENT_REFUNDED":
              await handleCancellation(supabaseAdmin, payment);
              break;
          }

          // Marcar como processado
          await supabaseAdmin
            .from("payment_events")
            .update({ status: "processed", processed_at: new Date().toISOString() })
            .eq("asaas_event_id", body.id);

          return new Response("OK", { status: 200 });
        } catch (err: any) {
          console.error("Webhook Error:", err);
          await supabaseAdmin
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

async function handlePayment(admin: any, payment: any) {
  if (!payment?.id) return;

  const { data: charge, error: chargeErr } = await admin
    .from("charges")
    .select("id")
    .eq("asaas_payment_id", payment.id)
    .maybeSingle();

  if (chargeErr) throw chargeErr;
  if (!charge) {
    console.warn("Webhook: no local charge for asaas payment", payment.id);
    return;
  }

  const { activateEnrollmentAfterPayment } = await import("@/services/enrollment-activation.server");
  await activateEnrollmentAfterPayment(charge.id);
}

async function handleOverdue(admin: any, payment: any) {
  if (!payment?.id) return;
  const { data: charge } = await admin
    .from("charges")
    .select("id, student_id")
    .eq("asaas_payment_id", payment.id)
    .maybeSingle();

  if (!charge) return;

  await admin
    .from("charges")
    .update({ status: "vencido" })
    .eq("id", charge.id);

  if (charge.student_id) {
    const { getStudentFinancialHealth } = await import("@/services/financial-motor.server");
    const health = await getStudentFinancialHealth(charge.student_id);
    const newStatus = health.is_regular ? "ativo" : "inadimplente";
    
    await admin.from("students").update({ status: newStatus }).eq("id", charge.student_id);
  }

  // Aviso de atraso na hora; a varredura de 15 min é a rede de segurança se isto falhar (não lança).
  const { gerarAvisosDaCobranca } = await import("@/services/avisos/gerar.server");
  await gerarAvisosDaCobranca(admin, charge.id);
}

async function handleCancellation(admin: any, payment: any) {
  if (!payment?.id) return;
  const { data: charge } = await admin
    .from("charges")
    .select("id, student_id")
    .eq("asaas_payment_id", payment.id)
    .maybeSingle();

  if (!charge) return;

  await admin
    .from("charges")
    .update({ status: "cancelado" })
    .eq("id", charge.id);

  if (charge.student_id) {
    // Matrícula travada: o aluno fica inativo de propósito; o cancelamento das cobranças não pode mudar isso.
    const { data: travada } = await admin
      .from("matricula_travas")
      .select("id")
      .eq("student_id", charge.student_id)
      .is("destravada_em", null)
      .limit(1);
    if (travada && travada.length > 0) return;

    const { getStudentFinancialHealth } = await import("@/services/financial-motor.server");
    const health = await getStudentFinancialHealth(charge.student_id);
    
    const newStatus = health.is_regular ? "ativo" : (health.status_summary === "blocked" ? "inativo" : "inadimplente");
    await admin.from("students").update({ status: newStatus }).eq("id", charge.student_id);
  }
}
