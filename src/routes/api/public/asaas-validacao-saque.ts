import { createFileRoute } from "@tanstack/react-router";

/**
 * Mecanismo de segurança de saques do Asaas (Integrações > Mecanismos de segurança): antes de liberar uma transferência feita
 * pela API, o Asaas faz POST aqui e só prossegue com `{"status":"APPROVED"}`. Aprovamos apenas o repasse que o próprio portal
 * pediu (ver `decidirSaque`). Token em `asaas-access-token` = `ASAAS_VALIDACAO_TOKEN`; sem ele a rota recusa tudo.
 * Atenção: o mecanismo vale para a CONTA inteira, então qualquer outro saque por API (de outro projeto) será recusado.
 */
export const Route = createFileRoute("/api/public/asaas-validacao-saque")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const json = (corpo: unknown, status = 200) =>
          new Response(JSON.stringify(corpo), { status, headers: { "content-type": "application/json; charset=utf-8" } });

        const token = process.env["ASAAS_VALIDACAO_TOKEN"];
        if (!token) {
          console.error("[repasse] validação de saque recusada: ASAAS_VALIDACAO_TOKEN não configurado");
          return json({ status: "REFUSED", refuseReason: "nao configurado" }, 503);
        }
        const { segredoConfere } = await import("@/lib/facial-auth.server");
        if (!segredoConfere(request.headers.get("asaas-access-token"), token)) return json({ erro: "nao_autorizado" }, 401);

        let corpo: unknown;
        try {
          corpo = await request.json();
        } catch {
          return json({ status: "REFUSED", refuseReason: "corpo invalido" });
        }

        try {
          const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
          const { configRepasse } = await import("@/lib/repasse");
          const { responderValidacaoSaque } = await import("@/services/repasse.server");
          return json(await responderValidacaoSaque(supabaseAdmin as never, corpo as never, configRepasse(process.env)));
        } catch (e) {
          console.error("[repasse] erro na validação de saque:", e);
          // Na dúvida, recusa: o dinheiro fica no Asaas e o repasse tenta de novo.
          return json({ status: "REFUSED", refuseReason: "erro interno" });
        }
      },
    },
  },
});
