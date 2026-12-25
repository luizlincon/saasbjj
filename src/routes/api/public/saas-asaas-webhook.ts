import { createFileRoute } from "@tanstack/react-router";

// Webhook do Asaas da PLATAFORMA (cobrança das academias). Separado de `asaas-webhook` (que é das mensalidades de cada
// academia) e com token próprio. Sem `SAAS_ASAAS_WEBHOOK_TOKEN` fica FECHADO.
export const Route = createFileRoute("/api/public/saas-asaas-webhook")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const esperado = process.env["SAAS_ASAAS_WEBHOOK_TOKEN"];
        if (!esperado) return new Response("Webhook not configured", { status: 503 });
        const { segredoConfere } = await import("@/lib/facial-auth.server");
        if (!segredoConfere(request.headers.get("asaas-access-token"), esperado)) return new Response("Unauthorized", { status: 401 });

        let corpo: unknown;
        try {
          corpo = await request.json();
        } catch {
          return new Response("Invalid JSON", { status: 400 });
        }
        if (!corpo || typeof corpo !== "object") return new Response("Ignored", { status: 200 });

        try {
          const { aplicarEventoDeCobranca } = await import("@/services/saas-cobranca.server");
          const { AsaasPlataforma } = await import("@/lib/payments/asaas-plataforma.server");
          await aplicarEventoDeCobranca(corpo as never, undefined, new Date(), { buscarPagamento: (id) => AsaasPlataforma.buscarPagamento(id) });
        } catch (e) {
          console.error("[saas] falha no webhook de cobrança:", e);
          return new Response("Error", { status: 500 }); // o Asaas tenta de novo
        }
        return new Response("OK", { status: 200 });
      },
    },
  },
});
