import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/api/public/asaas-webhook")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const asaasToken = process.env["ASAAS_WEBHOOK_TOKEN"];
        const receivedToken = request.headers.get("asaas-access-token");

        // 1. Validação de segurança básica (Token fixo do Asaas)
        // Se ASAAS_WEBHOOK_TOKEN estiver configurado, validar obrigatoriamente
        if (asaasToken && receivedToken !== asaasToken) {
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

  // Atualizar a cobrança local
  const { data: charge, error: chargeErr } = await admin
    .from("charges")
    .update({
      status: "pago",
      paid_at: new Date().toISOString(),
      paid_amount: Number(payment.value),
    })
    .eq("asaas_payment_id", payment.id)
    .select("student_id, enrollment_id")
    .maybeSingle();

  if (chargeErr) throw chargeErr;
  if (!charge) {
    console.warn("Webhook: no local charge for asaas payment", payment.id);
    return;
  }

  // Se o aluno era 'inativo' (pré-matrícula), ativa agora
  if (charge?.student_id) {
    const { data: student } = await admin
      .from("students")
      .select("status")
      .eq("id", charge.student_id)
      .single();

    if (student?.status === "inativo") {
      await admin
        .from("students")
        .update({ status: "ativo" })
        .eq("id", charge.student_id);
    }

    // Ativar matrícula
    if (charge?.enrollment_id) {
      await admin
        .from("enrollments")
        .update({ status: "ativa" })
        .eq("id", charge.enrollment_id);
    }

    // Criação automática de acesso (idempotente).
    // Falha aqui NUNCA invalida o pagamento — fica registrada para retry.
    try {
      const { provisionAccessForStudent } = await import("@/lib/account-provisioning.server");
      await provisionAccessForStudent(charge.student_id);
    } catch (err) {
      console.error("Account provisioning failed:", err);
    }
  }
}

async function handleOverdue(admin: any, payment: any) {
  if (!payment?.id) return;
  const { error } = await admin
    .from("charges")
    .update({ status: "vencido" })
    .eq("asaas_payment_id", payment.id);

  if (error) throw error;
}

async function handleCancellation(admin: any, payment: any) {
  if (!payment?.id) return;
  await admin
    .from("charges")
    .update({ status: "cancelado" })
    .eq("asaas_payment_id", payment.id);
}
