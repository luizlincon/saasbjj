import type { CanalEnvio } from "@/lib/avisos/tipos";
import { montarEmailHtml, ROTULO_BOTAO } from "@/lib/avisos/email-html";
import { postJson, resultadoDe } from "./http.server";

export interface ConfigResend {
  apiKey: string;
  /** Remetente de domínio verificado no Resend, ex.: `Progressive <avisos@progressivebjj.com.br>`. */
  from: string;
}

/** E-mail via Resend (HTTP, sem dependência nova). */
export function criarResend(cfg: ConfigResend, fetchFn: typeof fetch = fetch): CanalEnvio {
  return {
    async enviar(m) {
      const resposta = await postJson(fetchFn, "https://api.resend.com/emails", {
        headers: {
          Authorization: `Bearer ${cfg.apiKey}`,
          // Nova tentativa depois de timeout reaproveita a chave e o Resend não envia o e-mail duas vezes.
          ...(m.idempotencia ? { "Idempotency-Key": m.idempotencia } : {}),
        },
        corpo: {
          from: cfg.from,
          to: [m.destino],
          subject: m.assunto ?? "Aviso",
          text: m.texto,
          html: montarEmailHtml(m.texto, { assunto: m.assunto, rotuloBotao: ROTULO_BOTAO[m.templateKey] }),
        },
      });
      return resultadoDe(resposta, (corpo) => {
        const id = (corpo as { id?: unknown } | null)?.id;
        return typeof id === "string" && id ? id : undefined;
      });
    },
  };
}
