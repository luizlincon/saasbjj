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
            const { porAcademia } = await import("@/services/academia-timer.server");
            // SaaS: conta inadimplente além da carência passa a somente leitura. Erro aqui nunca atrapalha os avisos.
            try {
              const { suspenderInadimplentes } = await import("@/services/saas-cobranca.server");
              const suspensas = await suspenderInadimplentes();
              if (suspensas.length) console.warn("[saas] academias suspensas por inadimplência:", suspensas.length);
            } catch (e) {
              console.error("[saas] erro ao suspender inadimplentes:", e);
            }
            const resultado = await porAcademia(async () => {
            const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
            const { processarAvisos } = await import("@/services/avisos/processar.server");
            const { canalWhatsApp, canalEmail } =
              await import("@/services/avisos/canais/escolher-canais.server");

            const { AsaasClient } = await import("@/lib/payments/asaas.server");
            const { asaasConfigurado } = await import("@/services/integracoes.server");
            const temAsaas = await asaasConfigurado(); // a chave é da academia deste ciclo
            const { camposAsaas } = await import("@/lib/atraso");
            const { carregarRegraAtraso } = await import("@/services/regra-atraso.server");

            const { activateEnrollmentAfterPayment } = await import("@/services/enrollment-activation.server");

            const resultadoAvisos = await processarAvisos({
              supabase: supabaseAdmin,
              capturarLeads: true,
              aoPagarNoCartao: (chargeId) => activateEnrollmentAfterPayment(chargeId),
              conciliacao: temAsaas ? { asaas: AsaasClient, ativar: (chargeId) => activateEnrollmentAfterPayment(chargeId) } : null,
              // Sem chave do Asaas não há como cobrar: a fase de mensalidades é pulada.
              asaas: temAsaas ? AsaasClient : null,
              consorcio: temAsaas ? (AsaasClient as never) : null,
              camposAtrasoConsorcio: async () => camposAsaas(await carregarRegraAtraso(supabaseAdmin as never)),
              whatsapp: canalWhatsApp(process.env),
              email: canalEmail(process.env),
            });

            // Repasse do Asaas para a conta PJ (dias 6, 11, 16, 21, 26). Desligado por padrão; um erro aqui nunca atrapalha os avisos.
            let repasse: unknown = { fase: "desligado" };
            try {
              // O repasse (destino na conta PJ do dono) é configurado por ambiente, não por academia: só a academia nº 1 o usa.
              // Outra academia levaria o saldo dela para a conta do dono do SaaS.
              const { ACADEMIA_PADRAO_ID } = await import("@/lib/academia");
              const { academiaDoContexto } = await import("@/lib/tenant.server");
              const { configRepasse } = await import("@/lib/repasse");
              const config = configRepasse(process.env);
              if (config.ligado && temAsaas && academiaDoContexto() === ACADEMIA_PADRAO_ID) {
                const { brtParts } = await import("@/lib/brt");
                const { executarRepasse } = await import("@/services/repasse.server");
                const agora = brtParts(new Date());
                repasse = await executarRepasse({ admin: supabaseAdmin, asaas: AsaasClient, config, hojeISO: agora.todayISO, minutos: agora.minutes });
              }
            } catch (e) {
              console.error("[repasse] erro no timer:", e);
              repasse = { fase: "erro" };
            }
            // Lembrete de aula ~1 h antes (notificação no celular). Só com as chaves VAPID; erro aqui nunca atrapalha os avisos.
            let lembretes: unknown = { fase: "desligado" };
            try {
              const { criarEnvioPush } = await import("@/services/push/web-push.server");
              const enviar = criarEnvioPush(process.env);
              if (enviar) {
                const { enviarLembretesDeAula } = await import("@/services/push/push.server");
                lembretes = await enviarLembretesDeAula({ supabase: supabaseAdmin as never, enviar });
              }
            } catch (e) {
              console.error("[lembretes-aula] erro no timer:", e);
              lembretes = { fase: "erro" };
            }
            return { ...(resultadoAvisos as object), repasse, lembretes };
            });

            // Repasse para o dono de cada academia que recebe pelo FlowFight (inclusive suspensa: o dinheiro é dela).
            let recebimentos: unknown = 0;
            try {
              const { repassarAcademias } = await import("@/services/recebimento.server");
              const { executarRepasse } = await import("@/services/repasse.server");
              const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
              const { AsaasClient } = await import("@/lib/payments/asaas.server");
              const { brtParts } = await import("@/lib/brt");
              recebimentos = await repassarAcademias((config) => {
                const agora = brtParts(new Date());
                return executarRepasse({ admin: supabaseAdmin, asaas: AsaasClient, config, hojeISO: agora.todayISO, minutos: agora.minutes });
              });
            } catch (e) {
              console.error("[repasse] erro nos repasses das academias:", e);
              recebimentos = "erro";
            }
            return { ...resultado, recebimentos };
          },
        });
      },
    },
  },
});
