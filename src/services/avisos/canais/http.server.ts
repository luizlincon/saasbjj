import type { ResultadoEnvio } from "@/lib/avisos/tipos";

const TEMPO_LIMITE_MS = 15_000;

/** 4xx (menos 408/429) é erro do pedido ou da credencial: repetir não adianta. O resto vale tentar de novo. */
export function classificarHttp(status: number): { permanente: boolean } {
  if (status === 408 || status === 429) return { permanente: false };
  return { permanente: status >= 400 && status < 500 };
}

export type RespostaHttp = { status: number; corpo: unknown } | { erro: string };

/** POST JSON com tempo limite. Falha de rede ou estouro viram `{ erro }`; corpo que não é JSON vira `corpo: null`. */
export async function postJson(
  fetchFn: typeof fetch,
  url: string,
  opts: { headers: Record<string, string>; corpo: unknown },
): Promise<RespostaHttp> {
  try {
    const resposta = await fetchFn(url, {
      method: "POST",
      headers: { "content-type": "application/json", ...opts.headers },
      body: JSON.stringify(opts.corpo),
      signal: AbortSignal.timeout(TEMPO_LIMITE_MS),
    });
    const texto = await resposta.text();
    let corpo: unknown = null;
    try {
      corpo = JSON.parse(texto);
    } catch {
      // corpo que não é JSON (página de erro de proxy, por exemplo)
    }
    return { status: resposta.status, corpo };
  } catch (erro) {
    return { erro: erro instanceof Error ? erro.message : String(erro) };
  }
}

/**
 * Traduz a resposta HTTP em resultado de envio. Só é sucesso com 2xx **e** um id de mensagem no corpo.
 * Falha de rede, timeout, 408/429 e 5xx são transitórios (vale tentar de novo); 4xx e "2xx sem id" são permanentes.
 */
export function resultadoDe(
  resposta: RespostaHttp,
  extrairId: (corpo: unknown) => string | undefined,
): ResultadoEnvio {
  if ("erro" in resposta) return { ok: false, permanente: false, erro: resposta.erro };

  if (resposta.status >= 200 && resposta.status < 300) {
    const id = extrairId(resposta.corpo);
    // 2xx sem id reconhecível: o provedor pode TER aceitado a mensagem. Repetir mandaria a mesma mensagem de
    // novo ao cliente (até 4 vezes), então é falha permanente: uma pessoa confere em /avisos.
    return id
      ? { ok: true, idExterno: id }
      : {
          ok: false,
          permanente: true,
          erro: "resposta sem id de mensagem (a mensagem pode ter sido enviada; conferir)",
        };
  }

  const detalhe = detalheDoErro(resposta.corpo);
  return {
    ok: false,
    permanente: classificarHttp(resposta.status).permanente,
    erro: detalhe ? `HTTP ${resposta.status}: ${detalhe}` : `HTTP ${resposta.status}`,
  };
}

/**
 * Texto curto que o provedor devolveu no erro (Evolution: `{ response: { message: ["Connection Closed"] } }`, número sem
 * WhatsApp: `{ message: [{ exists: false }] }`). Sem isso a fila só guardava "HTTP 500" e ninguém sabia o motivo.
 */
export function detalheDoErro(corpo: unknown): string {
  const c = corpo as { response?: { message?: unknown }; message?: unknown; error?: unknown } | null;
  const bruto = c?.response?.message ?? c?.message ?? c?.error;
  const partes = (Array.isArray(bruto) ? bruto : [bruto]).flatMap((p) => {
    if (typeof p === "string") return [p];
    if (p && typeof p === "object") {
      const o = p as { exists?: unknown; message?: unknown };
      if (o.exists === false) return ["número sem WhatsApp"];
      if (typeof o.message === "string") return [o.message];
    }
    return [];
  });
  return partes.join("; ").replace(/\s+/g, " ").trim().slice(0, 140);
}
