import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

type Rpc = { rpc: (nome: string) => PromiseLike<{ data: unknown }> };

/** Só o dono (admin master) vê e muda para onde vai o dinheiro. */
async function exigirDono(cliente: unknown) {
  const { data } = await (cliente as Rpc).rpc("is_admin_master");
  if (!data) throw new Error("Apenas o dono da academia pode ver os dados de recebimento.");
}

export const statusRecebimentoFn = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await exigirDono(context.supabase);
    const { lerRecebimento } = await import("./recebimento.server");
    const { mascarar, recebimentoLigado } = await import("@/lib/recebimento");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const linha = await lerRecebimento();
    const { data: repasses } = await (supabaseAdmin as any)
      .from("repasses")
      .select("data_ref, valor, status")
      .gt("valor", 0)
      .order("data_ref", { ascending: false })
      .limit(12);
    return {
      ativo: recebimentoLigado(process.env),
      cadastro: linha ? { nome: linha.nome, cpf: mascarar(linha.cpf), pixTipo: linha.pix_tipo, pixChave: mascarar(linha.pix_chave) } : null,
      repasses: ((repasses ?? []) as { data_ref: string; valor: number; status: string }[]).map((r) => ({ data: r.data_ref, valor: Number(r.valor), status: r.status })),
    };
  });

export const salvarRecebimentoFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z.object({ nome: z.string().max(200), cpf: z.string().max(20), pixTipo: z.enum(["CPF", "CNPJ", "EMAIL", "PHONE", "EVP"]), pixChave: z.string().max(160) }).parse(d),
  )
  .handler(async ({ data, context }) => {
    await exigirDono(context.supabase);
    const { validarRecebimento } = await import("@/lib/recebimento");
    const lido = validarRecebimento(data);
    if (!lido.ok) throw new Error(lido.erro);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { error } = await (supabaseAdmin as any).from("academia_recebimento").upsert(
      {
        nome: lido.valor.nome,
        cpf: lido.valor.cpf,
        pix_tipo: lido.valor.pixTipo,
        pix_chave: lido.valor.pixChave,
        atualizado_em: new Date().toISOString(),
        atualizado_por: context.userId,
      },
      { onConflict: "academia_id" },
    );
    if (error) {
      console.error("[recebimento] não salvei:", error.message);
      throw new Error("Não foi possível salvar agora. Tente de novo.");
    }
    const { limparCacheDeIntegracoes } = await import("./integracoes.server");
    limparCacheDeIntegracoes();
    return { ok: true as const };
  });
