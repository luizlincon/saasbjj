import { createFileRoute } from "@tanstack/react-router";

/**
 * Avisos do Wellhub (agendamento, cancelamento, check-in). Autenticada pela assinatura do corpo (`X-Gympass-Signature`,
 * HMAC-SHA1 com o segredo `WELLHUB_WEBHOOK_SECRET`). Sem segredo configurado a rota FICA FECHADA (503).
 * O Wellhub dá 1 s de prazo: o serviço só grava e enfileira avisos.
 */
export const Route = createFileRoute("/api/public/wellhub-webhook")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const resposta = (corpo: unknown, status: number) =>
          new Response(JSON.stringify(corpo), { status, headers: { "content-type": "application/json; charset=utf-8" } });

        const corpoBruto = await request.text();
        if (corpoBruto.length > 200_000) return resposta({ erro: "corpo_grande_demais" }, 413);

        try {
          const { receberEventoWellhub } = await import("@/services/wellhub.server");
          const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
          const r = await receberEventoWellhub(corpoBruto, request.headers.get("x-gympass-signature"), {
            supabase: supabaseAdmin,
            segredo: process.env["WELLHUB_WEBHOOK_SECRET"],
          });
          if (!r.ok) return resposta({ erro: r.erro }, r.status);
          return resposta({ ok: true, duplicado: r.duplicado }, 200);
        } catch (erro) {
          // 500 faz o Wellhub repetir; o evento é idempotente.
          console.error("[wellhub] erro ao receber evento:", erro);
          return resposta({ erro: "interno" }, 500);
        }
      },
    },
  },
});
