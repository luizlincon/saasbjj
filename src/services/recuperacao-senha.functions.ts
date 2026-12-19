import { createServerFn } from "@tanstack/react-start";
import { getRequest } from "@tanstack/react-start/server";
import { z } from "zod";
import { LimitadorDeTentativas } from "@/lib/segunda-via";

// Por IP e por dado informado: impede usar a tela para encher o WhatsApp de alguém ou varrer cadastros. Em memória (um servidor só).
const porIp = new LimitadorDeTentativas(6, 15 * 60_000);
const porIdentificador = new LimitadorDeTentativas(3, 15 * 60_000);

function ipDaRequisicao(): string {
  const h = getRequest()?.headers;
  return (h?.get("x-forwarded-for")?.split(",")[0] ?? h?.get("x-real-ip") ?? "desconhecido").trim();
}

/** Pública. Responde SEMPRE a mesma coisa, exista ou não o cadastro. */
export const solicitarRecuperacaoSenhaFn = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) => z.object({ identificador: z.string().trim().min(5).max(200) }).parse(d))
  .handler(async ({ data }) => {
    const chave = data.identificador.toLowerCase().replace(/\D/g, "") || data.identificador.toLowerCase();
    if (!porIp.tentar(ipDaRequisicao()) || !porIdentificador.tentar(chave)) {
      throw new Error("Muitas tentativas. Aguarde alguns minutos ou fale com a recepção.");
    }
    try {
      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
      const { canalWhatsApp } = await import("@/services/avisos/canais/escolher-canais.server");
      const { solicitarRecuperacao } = await import("./recuperacao-senha.server");
      await solicitarRecuperacao({
        admin: supabaseAdmin as never,
        whatsapp: canalWhatsApp(await (await import("@/services/integracoes.server")).envDaAcademia()),
        siteUrl: process.env["PUBLIC_SITE_URL"] ?? new URL(getRequest().url).origin,
        identificador: data.identificador,
      });
    } catch (e) {
      console.error("[recuperacao-senha]", e instanceof Error ? e.message : e);
    }
    return { ok: true as const };
  });
