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
    return estadoProvedores(await (await import("../integracoes.server")).envDaAcademia());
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
    const envDaAcademia_ = await (await import("../integracoes.server")).envDaAcademia();
    const { enviarTesteDeCanal } = await import("./teste-envio.server");
    return enviarTesteDeCanal({
      canal: data.canal,
      destino: data.destino,
      whatsapp: canalWhatsApp(envDaAcademia_),
      email: canalEmail(envDaAcademia_),
    });
  });


/** Estado das chaves de liga/desliga de cada aviso. Só a administração. `disponivel: false` = a migration ainda não foi aplicada (tudo ligado). */
export const listarChavesDeAvisos = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { data: ehAdmin } = await context.supabase.rpc("is_admin");
    if (!ehAdmin) throw new Error("Sem permissão");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { lerChaves } = await import("./chaves.server");
    const { error } = await supabaseAdmin.from("avisos_chaves" as never).select("chave").limit(1);
    return { chaves: await lerChaves(supabaseAdmin as never), disponivel: !error };
  });

/** Liga ou desliga uma ou várias chaves de aviso. Só a administração. */
export const definirChavesDeAvisos = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data) => z.object({ chaves: z.array(z.string().max(60)).min(1).max(40), ligado: z.boolean() }).parse(data))
  .handler(async ({ data, context }) => {
    const { data: ehAdmin } = await context.supabase.rpc("is_admin");
    if (!ehAdmin) throw new Error("Sem permissão");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { definirChaves } = await import("./chaves.server");
    try {
      await definirChaves(supabaseAdmin as never, data.chaves, data.ligado, context.userId);
    } catch (erro) {
      console.error("[avisos] falha ao mudar as chaves:", erro);
      throw new Error("Não consegui mudar a chave agora. Se continuar, a migration das chaves de aviso ainda não foi aplicada.");
    }
    return { ok: true as const };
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
    const envDaAcademia_ = await (await import("../integracoes.server")).envDaAcademia();
    const provedor = (envDaAcademia_["WHATSAPP_PROVIDER"] ?? "").trim().toLowerCase();
    const cfg = configDoEnv(envDaAcademia_);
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
    const cfg = configDoEnv(await (await import("../integracoes.server")).envDaAcademia());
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
    const cfg = configDoEnv(await (await import("../integracoes.server")).envDaAcademia());
    if (!cfg) return { ok: false, erro: "Evolution não configurada no servidor." };
    return desconectar(cfg);
  });
