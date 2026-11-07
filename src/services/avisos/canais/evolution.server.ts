import type { CanalEnvio } from "@/lib/avisos/tipos";
import { postJson, resultadoDe } from "./http.server";

export interface ConfigEvolution {
  url: string;
  apiKey: string;
  instance: string;
}

/**
 * WhatsApp via Evolution API (não oficial, hospedado no `nexus`). Texto livre, sem modelo aprovado.
 * Formato `sendText` da v2 — conferir na documentação da versão instalada.
 */
export function criarEvolution(cfg: ConfigEvolution, fetchFn: typeof fetch = fetch): CanalEnvio {
  const url = `${cfg.url.replace(/\/+$/, "")}/message/sendText/${encodeURIComponent(cfg.instance)}`;
  return {
    async enviar(m) {
      const resposta = await postJson(fetchFn, url, {
        headers: {
          apikey: cfg.apiKey,
          // O portal desiste em 15 s e repete; com a chave, o gateway devolve a mensagem já enviada em vez de reenviar.
          ...(m.idempotencia ? { "Idempotency-Key": m.idempotencia } : {}),
        },
        corpo: { number: m.destino, text: m.texto },
      });
      return resultadoDe(resposta, (corpo) => {
        const id = (corpo as { key?: { id?: unknown } } | null)?.key?.id;
        return typeof id === "string" && id ? id : undefined;
      });
    },
  };
}
