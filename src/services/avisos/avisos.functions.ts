import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { estadoProvedores } from "./canais/escolher-canais.server";

/**
 * Estado dos provedores de envio (desligado, evolution, meta, resend ou mal configurado) para a tela `/avisos`.
 * Só a administração vê; as variáveis de ambiente em si nunca saem do servidor, só o nome do estado.
 */
export const estadoDosProvedores = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { data: ehAdmin } = await context.supabase.rpc("is_admin");
    if (!ehAdmin) throw new Error("Sem permissão");
    return estadoProvedores(process.env);
  });

/**
 * Envia uma mensagem de TESTE ao telefone/e-mail que o administrador digitar, pelo provedor configurado no servidor.
 * Só a administração; serve para provar o provedor antes de ligar para os clientes (ver `teste-envio.server.ts`).
 */
export const enviarTesteDeEnvio = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data) =>
    z.object({ canal: z.enum(["whatsapp", "email"]), destino: z.string().max(200) }).parse(data),
  )
  .handler(async ({ data, context }) => {
    const { data: ehAdmin } = await context.supabase.rpc("is_admin");
    if (!ehAdmin) throw new Error("Sem permissão");
    const { canalWhatsApp, canalEmail } = await import("./canais/escolher-canais.server");
    const { enviarTesteDeCanal } = await import("./teste-envio.server");
    return enviarTesteDeCanal({
      canal: data.canal,
      destino: data.destino,
      whatsapp: canalWhatsApp(process.env),
      email: canalEmail(process.env),
    });
  });


/** Estado da conexão do WhatsApp (Evolution). Só a administração. */
export const estadoDoWhatsApp = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    {
      const { data: ehAdmin } = await context.supabase.rpc("is_admin");
      if (!ehAdmin) throw new Error("Sem permissão");
    }
    const { configDoEnv, consultarEstado } = await import("./canais/evolution-conexao.server");
    const provedor = (process.env["WHATSAPP_PROVIDER"] ?? "").trim().toLowerCase();
    const cfg = configDoEnv(process.env);
    if (!cfg) return { configurado: false as const, provedor, estado: "indisponivel" as const };
    return { configurado: true as const, provedor, estado: await consultarEstado(cfg) };
  });

/** QR Code para parear o WhatsApp Business no celular. Só a administração. */
export const gerarQrDoWhatsApp = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    {
      const { data: ehAdmin } = await context.supabase.rpc("is_admin");
      if (!ehAdmin) throw new Error("Sem permissão");
    }
    const { configDoEnv, obterQr } = await import("./canais/evolution-conexao.server");
    const cfg = configDoEnv(process.env);
    if (!cfg) return { ok: false as const, erro: "Evolution não configurada no servidor." };
    return obterQr(cfg);
  });

/** Desconecta o WhatsApp. Só a administração. */
export const desconectarWhatsApp = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    {
      const { data: ehAdmin } = await context.supabase.rpc("is_admin");
      if (!ehAdmin) throw new Error("Sem permissão");
    }
    const { configDoEnv, desconectar } = await import("./canais/evolution-conexao.server");
    const cfg = configDoEnv(process.env);
    if (!cfg) return { ok: false, erro: "Evolution não configurada no servidor." };
    return desconectar(cfg);
  });
