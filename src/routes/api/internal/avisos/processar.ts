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

            return processarAvisos({
              supabase: supabaseAdmin,
              whatsapp: canalWhatsApp(process.env),
              email: canalEmail(process.env),
            });
          },
        });
      },
    },
  },
});
