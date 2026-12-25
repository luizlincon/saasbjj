import { createStart, createCsrfMiddleware, createMiddleware } from "@tanstack/react-start";

import { renderErrorPage } from "./lib/error-page";
import { attachSupabaseAuth } from "@/integrations/supabase/auth-attacher";

const errorMiddleware = createMiddleware().server(async ({ next }) => {
  try {
    return await next();
  } catch (error) {
    if (error != null && typeof error === "object" && "statusCode" in error) {
      throw error;
    }
    console.error(error);
    return new Response(renderErrorPage(), {
      status: 500,
      headers: { "content-type": "text/html; charset=utf-8" },
    });
  }
});

// Start installs this automatically when src/start.ts is absent; defining the
// file opts out, so re-add it explicitly to keep server functions protected
// from cross-site requests.
const csrfMiddleware = createCsrfMiddleware({
  filter: (ctx) => ctx.handlerType === "serverFn",
});

// SaaS multi-academia: define a academia da requisição (usuário logado, endereço da página pública ou única academia)
// para o cliente de serviço escopado. Sem academia, segue sem contexto: as consultas escopadas falham em vez de vazar.
const academiaMiddleware = createMiddleware().server(async ({ request, next }) => {
  const { resolverAcademiaDaRequisicao } = await import("@/services/academia-requisicao.server");
  const { comAcademia } = await import("@/lib/tenant.server");
  const { academiaEstaSomenteLeitura } = await import("@/services/saas-assinatura.server");
  const academiaId = await resolverAcademiaDaRequisicao(request);
  if (!academiaId) return next();
  // Conta suspensa/cancelada/trial vencido: o cliente escopado recusa escrita (a leitura segue; os dados nunca somem).
  const somenteLeitura = await academiaEstaSomenteLeitura(academiaId);
  return comAcademia(academiaId, () => next(), { somenteLeitura });
});

// P0: quem entrou com senha provisória (must_change_password) não chama server function até trocar,
// exceto confirmar a própria troca. Antes a trava era só o redirect da UI.
const mustChangeMiddleware = createMiddleware({ type: "function" }).server(async ({ next, serverFnMeta }) => {
  const { getRequest } = await import("@tanstack/react-start/server");
  const { exigirSenhaTrocada } = await import("@/lib/must-change.server");
  await exigirSenhaTrocada(getRequest()?.headers.get("authorization") ?? null, serverFnMeta?.name);
  return next();
});

export const startInstance = createStart(() => ({
  functionMiddleware: [attachSupabaseAuth, mustChangeMiddleware],
  requestMiddleware: [errorMiddleware, csrfMiddleware, academiaMiddleware],
}));
