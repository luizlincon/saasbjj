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
          // A academia vem do REPASSE que o portal criou (o Asaas não tem usuário nem academia).
          const { supabaseAdminBruto } = await import("@/integrations/supabase/client.server");
          const { ACADEMIA_PADRAO_ID } = await import("@/lib/academia");
          const { comAcademia } = await import("@/lib/tenant.server");
          const ref = (corpo as { transfer?: { externalReference?: unknown } } | null)?.transfer?.externalReference;
          let academiaId: string = ACADEMIA_PADRAO_ID;
          if (typeof ref === "string" && /^[0-9a-f-]{36}$/i.test(ref)) {
            const { data } = await (supabaseAdminBruto as any).from("repasses").select("academia_id").eq("id", ref).maybeSingle();
            academiaId = (data as { academia_id?: string } | null)?.academia_id ?? ACADEMIA_PADRAO_ID;
          }
          return await comAcademia(academiaId, async () => {
            let config = configRepasse(process.env);
            if (academiaId !== ACADEMIA_PADRAO_ID) {
              const { configDaAcademia } = await import("@/lib/recebimento");
              const { lerRecebimento } = await import("@/services/recebimento.server");
              config = configDaAcademia(process.env, await lerRecebimento());
            }
            return json(await responderValidacaoSaque(supabaseAdmin as never, corpo as never, config));
          });
        } catch (e) {
          console.error("[repasse] erro na validação de saque:", e);
          // Na dúvida, recusa: o dinheiro fica no Asaas e o repasse tenta de novo.
          return json({ status: "REFUSED", refuseReason: "erro interno" });
        }
      },
    },
  },
});
