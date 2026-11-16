import { createFileRoute } from "@tanstack/react-router";

/**
 * Chamada pelo timer do `nexus` (deploy/avisos.timer): gera os avisos devidos e envia os pendentes.
 * Autenticada por segredo (`AVISOS_CRON_SECRET`); ver `processar.handler.ts`.
 */
export const Route = createFileRoute("/api/internal/avisos/processar")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const { handleProcessarAvisos } = await import("@/services/avisos/processar.handler");

        return handleProcessarAvisos(request, {
          segredo: process.env["AVISOS_CRON_SECRET"],
          executar: async () => {
            const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
            const { processarAvisos } = await import("@/services/avisos/processar.server");
            const { canalWhatsApp, canalEmail } =
              await import("@/services/avisos/canais/escolher-canais.server");

            const { AsaasClient } = await import("@/lib/payments/asaas.server");
            const { camposAsaas } = await import("@/lib/atraso");
            const { carregarRegraAtraso } = await import("@/services/regra-atraso.server");

            const { activateEnrollmentAfterPayment } = await import("@/services/enrollment-activation.server");

            return processarAvisos({
              supabase: supabaseAdmin,
              capturarLeads: true,
              aoPagarNoCartao: (chargeId) => activateEnrollmentAfterPayment(chargeId),
              conciliacao: process.env["ASAAS_API_KEY"] ? { asaas: AsaasClient, ativar: (chargeId) => activateEnrollmentAfterPayment(chargeId) } : null,
              // Sem chave do Asaas não há como cobrar: a fase de mensalidades é pulada.
              asaas: process.env["ASAAS_API_KEY"] ? AsaasClient : null,
              consorcio: process.env["ASAAS_API_KEY"] ? (AsaasClient as never) : null,
              camposAtrasoConsorcio: async () => camposAsaas(await carregarRegraAtraso(supabaseAdmin as never)),
              whatsapp: canalWhatsApp(process.env),
              email: canalEmail(process.env),
            });
          },
        });
      },
    },
  },
});
