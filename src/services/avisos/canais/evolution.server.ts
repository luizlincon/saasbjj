import type { CanalEnvio } from "@/lib/avisos/tipos";
import { consultarEstado } from "./evolution-conexao.server";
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
    async disponivel() {
      // Só "desconectado" e "conectando" (QR pendente) travam o envio. Se a consulta de estado em si falhar ("indisponivel"),
      // tenta enviar mesmo assim: o envio decide, e a falha entra na fila de novas tentativas.
      const estado = await consultarEstado({ url: cfg.url, apiKey: cfg.apiKey, instance: cfg.instance }, fetchFn);
      return estado !== "desconectado" && estado !== "conectando";
    },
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
