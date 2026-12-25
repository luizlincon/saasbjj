import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

/** Marca pública da academia desta requisição (usuário logado: a dele; visitante: a do link). Público de propósito. */
export const academiaAtualFn = createServerFn({ method: "GET" }).handler(async () => {
  const { academiaAtual } = await import("./academia-atual.server");
  return academiaAtual();
});

const entradaMarca = z.object({
  logoUrl: z.string().max(500),
  corPrimaria: z.string().max(20),
  whatsapp: z.string().max(30),
  endereco: z.string().max(200),
});

/**
 * Salva a marca da academia DO CONTEXTO (logo, cor, WhatsApp, endereço). Só administração,
 * e o id gravado é sempre o do contexto da requisição — o cliente não escolhe academia.
 */
export const salvarMarcaAcademiaFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => entradaMarca.parse(d))
  .handler(async ({ data, context }) => {
    const { data: isAdmin } = await (context.supabase as { rpc: (nome: string) => PromiseLike<{ data: unknown }> }).rpc("is_admin");
    if (!isAdmin) throw new Error("Apenas a administração pode alterar a marca da academia.");
    const { validarEntradaMarca } = await import("@/lib/marca-academia");
    const lido = validarEntradaMarca(data);
    if (!lido.ok) throw new Error(lido.erro);
    const { exigirAcademiaDoContexto } = await import("@/lib/tenant.server");
    const academiaId = exigirAcademiaDoContexto("salvar marca da academia");
    // Cliente ESCOPADO de propósito: conta suspensa/trial vencido (somente leitura) não altera a vitrine.
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: gravadas, error } = await supabaseAdmin.from("academias").update(lido.valor).eq("id", academiaId).select("id");
    if (error || !gravadas?.length) throw new Error("Não foi possível salvar a marca agora. Tente de novo.");
    const { academiaAtual } = await import("./academia-atual.server");
    return academiaAtual();
  });

/**
 * Envia (ou remove, com `imagem: null`) a logo da academia DO CONTEXTO e já grava na marca.
 * A imagem vai para o balde público `logos` do Storage, numa pasta por academia.
 */
export const enviarLogoAcademiaFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ imagem: z.string().max(1_500_000).nullable() }).parse(d))
  .handler(async ({ data, context }) => {
    const { data: isAdmin } = await (context.supabase as { rpc: (nome: string) => PromiseLike<{ data: unknown }> }).rpc("is_admin");
    if (!isAdmin) throw new Error("Apenas a administração pode alterar a logo da academia.");
    const { exigirAcademiaDoContexto } = await import("@/lib/tenant.server");
    const academiaId = exigirAcademiaDoContexto("enviar logo da academia");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    let logoUrl: string | null = null;
    if (data.imagem !== null) {
      const { BALDE_LOGOS, LOGO_MAX_BYTES, lerLogoEnviada } = await import("@/lib/logo-upload");
      const bytes = lerLogoEnviada(data.imagem);
      if (!bytes) throw new Error("Imagem inválida ou grande demais.");
      // Cria o balde na primeira vez; se já existe, o erro é ignorado e o envio abaixo decide.
      await supabaseAdmin.storage.createBucket(BALDE_LOGOS, { public: true, fileSizeLimit: LOGO_MAX_BYTES, allowedMimeTypes: ["image/png"] });
      const balde = supabaseAdmin.storage.from(BALDE_LOGOS);
      const caminho = `${academiaId}/logo.png`;
      const { error } = await balde.upload(caminho, bytes, { contentType: "image/png", upsert: true });
      if (error) {
        console.error("[logo] envio falhou:", error.message);
        throw new Error("Não foi possível enviar a logo agora. Tente de novo.");
      }
      // `?v=` troca o endereço a cada envio, para o navegador não mostrar a logo antiga do cache.
      const { logoSegura } = await import("@/lib/marca-academia");
      logoUrl = logoSegura(`${balde.getPublicUrl(caminho).data.publicUrl}?v=${Date.now()}`);
      if (!logoUrl) throw new Error("O endereço gerado para a logo não é válido.");
    }
    const { data: gravadas, error } = await supabaseAdmin.from("academias").update({ logo_url: logoUrl }).eq("id", academiaId).select("id");
    if (error || !gravadas?.length) throw new Error("Não foi possível salvar a logo agora. Tente de novo.");
    return { logoUrl };
  });
