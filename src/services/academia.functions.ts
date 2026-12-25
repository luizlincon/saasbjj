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
