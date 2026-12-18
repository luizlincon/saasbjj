import { createFileRoute } from "@tanstack/react-router";

/**
 * Avisos da YouDraw (andamento e rastreio dos pedidos de entrega em casa). Autenticada pela assinatura
 * (`X-YouDraw-Signature` = v1= HMAC-SHA256 de `timestamp.corpo`, segredo `YOUDRAW_WEBHOOK_SECRET`). Sem segredo a rota FICA FECHADA (503).
 * A YouDraw espera resposta em até 10 s e repete em caso de erro; cada entrega é processada uma vez (`youdraw_eventos`).
 */
export const Route = createFileRoute("/api/public/youdraw-webhook")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const resposta = (corpo: unknown, status: number) =>
          new Response(JSON.stringify(corpo), {
            status,
            headers: { "content-type": "application/json; charset=utf-8" },
          });

        const corpoBruto = await request.text();
        if (corpoBruto.length > 500_000) return resposta({ erro: "corpo_grande_demais" }, 413);

        try {
          // SaaS multi-academia: a academia vem do pedido do aviso; sem achar, segue com o contexto que já houver.
          const { academiaDoAvisoYouDraw } = await import("@/services/academia-pagamento.server");
          const academiaId = await academiaDoAvisoYouDraw(corpoBruto);
          const { comAcademia } = await import("@/lib/tenant.server");
          const executar = <T,>(fn: () => Promise<T>) => (academiaId ? comAcademia(academiaId, fn) : fn());
          return await executar(async () => {
          const { receberAvisoYouDraw } = await import("@/services/youdraw.server");
          const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
          const r = await receberAvisoYouDraw(
            supabaseAdmin,
            {
              corpoBruto,
              entregaId: request.headers.get("x-youdraw-delivery"),
              timestamp: request.headers.get("x-youdraw-timestamp"),
              assinatura: request.headers.get("x-youdraw-signature"),
            },
            process.env["YOUDRAW_WEBHOOK_SECRET"],
          );
          return resposta(r.corpo, r.status);
          });
        } catch (erro) {
          // 500 faz a YouDraw repetir; o processamento é idempotente.
          console.error("[youdraw] erro ao receber aviso:", erro);
          return resposta({ erro: "interno" }, 500);
        }
      },
    },
  },
});
