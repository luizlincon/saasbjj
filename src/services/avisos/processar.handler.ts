import { segredoConfere } from "@/lib/facial-auth.server";

/**
 * Lógica da rota interna `POST /api/internal/avisos/processar`, chamada pelo timer do `nexus` a cada 15 min.
 * Separada da rota para ser testável sem banco nem servidor.
 *
 * O controle de acesso é o segredo (`x-avisos-secret`). Atrás do Tailscale Funnel/Caddy todo acesso externo
 * também chega como 127.0.0.1, então olhar o IP não protege; como reforço, a rota recusa qualquer requisição
 * que traga cabeçalho de proxy (o timer chama direto, sem eles).
 */

export interface ProcessarDeps {
  /** Valor esperado de `x-avisos-secret` (`AVISOS_CRON_SECRET`). Sem ele, tudo é recusado. */
  segredo: string | undefined;
  executar: () => Promise<unknown>;
}

function json(corpo: unknown, status: number): Response {
  return new Response(JSON.stringify(corpo), {
    status,
    headers: { "content-type": "application/json; charset=utf-8" },
  });
}

export async function handleProcessarAvisos(
  request: Request,
  deps: ProcessarDeps,
): Promise<Response> {
  if (!segredoConfere(request.headers.get("x-avisos-secret"), deps.segredo)) {
    return json({ erro: "nao_autorizado" }, 401);
  }
  if (request.headers.has("x-forwarded-for") || request.headers.has("forwarded")) {
    return json({ erro: "proibido" }, 403);
  }

  try {
    return json({ ok: true, resultado: await deps.executar() }, 200);
  } catch (erro) {
    console.error("[avisos] erro ao processar:", erro);
    return json({ erro: "interno" }, 500);
  }
}
