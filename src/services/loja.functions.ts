import { createServerFn } from "@tanstack/react-start";
import { getRequest } from "@tanstack/react-start/server";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { MAX_IMAGENS_POR_PRODUTO, slugificar } from "@/lib/loja";
import { LimitadorDeTentativas } from "@/lib/segunda-via";

// Vitrine e pedido são públicos: limites por IP (e por CPF no pedido) para ninguém abrir cobranças em série.
const leituraPorIp = new LimitadorDeTentativas(120, 10 * 60_000);
const pedidoPorIp = new LimitadorDeTentativas(8, 30 * 60_000);
const pedidoPorCpf = new LimitadorDeTentativas(5, 60 * 60_000);
const consultaPorIp = new LimitadorDeTentativas(300, 10 * 60_000);

function ipDaRequisicao(): string {
  const h = getRequest()?.headers;
  return (h?.get("x-forwarded-for")?.split(",")[0] ?? h?.get("x-real-ip") ?? "desconhecido").trim();
}

export const vitrineFn = createServerFn({ method: "POST" }).handler(async () => {
  if (!leituraPorIp.tentar(ipDaRequisicao())) throw new Error("Muitas consultas. Aguarde alguns minutos.");
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { listarVitrine } = await import("./loja.server");
  return listarVitrine(supabaseAdmin);
});

export const produtoLojaFn = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) => z.object({ slug: z.string().min(1).max(60) }).parse(d))
  .handler(async ({ data }) => {
    if (!leituraPorIp.tentar(ipDaRequisicao())) throw new Error("Muitas consultas. Aguarde alguns minutos.");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { produtoPorSlug } = await import("./loja.server");
    return produtoPorSlug(supabaseAdmin, data.slug);
  });

export const criarPedidoLojaFn = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) =>
    z
      .object({
        nome: z.string().min(3).max(120),
        cpf: z.string().min(11).max(14),
        telefone: z.string().min(8).max(25),
        email: z.string().max(255).optional(),
        itens: z.array(z.object({ produtoId: z.string().uuid(), tamanho: z.string().max(20).nullable(), quantidade: z.number().int().min(1).max(10) })).min(1).max(20),
        consentimento: z.literal(true),
        /** Campo-isca: pessoas não veem, robôs preenchem. */
        site: z.string().max(0).optional(),
      })
      .parse(d),
  )
  .handler(async ({ data }) => {
    const cpf = data.cpf.replace(/\D/g, "");
    if (!pedidoPorIp.tentar(ipDaRequisicao()) || !pedidoPorCpf.tentar(cpf)) {
      return { ok: false as const, erro: "Muitas tentativas. Aguarde um pouco ou fale com a recepção." };
    }
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { AsaasClient } = await import("@/lib/payments/asaas.server");
    const { brtParts } = await import("@/lib/brt");
    const { PedidoInvalido } = await import("@/lib/loja");
    const { criarPedido } = await import("./loja.server");
    try {
      const r = await criarPedido(
        { admin: supabaseAdmin, asaas: AsaasClient as never, hoje: brtParts(new Date()).todayISO },
        { nome: data.nome, cpf: data.cpf, telefone: data.telefone, email: data.email ?? null },
        data.itens,
      );
      return { ok: true as const, ...r };
    } catch (e) {
      if (e instanceof PedidoInvalido) return { ok: false as const, erro: e.message };
      console.error("[loja] falha ao criar pedido:", (e as Error).message);
      return { ok: false as const, erro: "Não consegui gerar o PIX agora. Tente de novo em instantes ou chame a recepção." };
    }
  });

export const consultarPedidoLojaFn = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) => z.object({ paymentId: z.string().min(5).max(60) }).parse(d))
  .handler(async ({ data }) => {
    if (!consultaPorIp.tentar(ipDaRequisicao())) throw new Error("Muitas consultas.");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { consultarPedido } = await import("./loja.server");
    return consultarPedido(supabaseAdmin, data.paymentId);
  });

// ---------------------------------------------------------------- administração

async function exigirAdmin(context: { userId: string }, admin: any): Promise<void> {
  const { data: papeis } = await admin.from("user_roles").select("role").eq("user_id", context.userId);
  const roles = ((papeis ?? []) as Array<{ role: string }>).map((r) => r.role);
  if (!roles.includes("admin") && !roles.includes("admin_master")) throw new Error("Acesso negado.");
}

export const lojaAdminProdutosFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const admin: any = supabaseAdmin;
    await exigirAdmin(context, admin);
    const { data, error } = await admin
      .from("loja_produtos")
      .select("id, slug, nome, categoria, descricao, preco, tamanhos, tamanhos_esgotados, esgotado, ativo, ordem, loja_imagens(id, ordem)")
      .order("ordem")
      .order("created_at", { ascending: false });
    if (error) throw error;
    return ((data ?? []) as any[]).map((p) => ({
      id: p.id as string,
      slug: p.slug as string,
      nome: p.nome as string,
      categoria: p.categoria as string,
      descricao: (p.descricao ?? null) as string | null,
      preco: Number(p.preco),
      tamanhos: (p.tamanhos ?? []) as string[],
      tamanhosEsgotados: (p.tamanhos_esgotados ?? []) as string[],
      esgotado: !!p.esgotado,
      ativo: !!p.ativo,
      ordem: Number(p.ordem),
      imagens: ((p.loja_imagens ?? []) as Array<{ id: string; ordem: number }>).sort((a, b) => a.ordem - b.ordem).map((i) => i.id),
    }));
  });

const tamanho = z.string().trim().min(1).max(12);

export const lojaSalvarProdutoFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z
      .object({
        id: z.string().uuid().optional(),
        nome: z.string().trim().min(2).max(120),
        categoria: z.string().trim().min(2).max(40),
        descricao: z.string().trim().max(2000).nullable().optional(),
        preco: z.number().min(5).max(100000),
        tamanhos: z.array(tamanho).max(15),
        tamanhosEsgotados: z.array(tamanho).max(15),
        esgotado: z.boolean(),
        ativo: z.boolean(),
        ordem: z.number().int().min(-9999).max(9999),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const admin: any = supabaseAdmin;
    await exigirAdmin(context, admin);
    const tamanhos = [...new Set(data.tamanhos)];
    const campos = {
      nome: data.nome,
      categoria: data.categoria,
      descricao: data.descricao || null,
      preco: Math.round(data.preco * 100) / 100,
      tamanhos,
      tamanhos_esgotados: [...new Set(data.tamanhosEsgotados)].filter((t) => tamanhos.includes(t)),
      esgotado: data.esgotado,
      ativo: data.ativo,
      ordem: data.ordem,
    };
    if (data.id) {
      const { error } = await admin.from("loja_produtos").update(campos).eq("id", data.id);
      if (error) throw error;
      return { id: data.id };
    }
    // Slug único: nome + sufixo numérico se já existir.
    const base = slugificar(data.nome) || "produto";
    for (let n = 0; n < 20; n++) {
      const slug = n === 0 ? base : `${base}-${n + 1}`;
      const { data: criado, error } = await admin.from("loja_produtos").insert({ ...campos, slug }).select("id").single();
      if (!error) return { id: String((criado as any).id) };
      if (error.code !== "23505") throw error;
    }
    throw new Error("Não consegui gerar um endereço único para o produto.");
  });

export const lojaExcluirProdutoFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ id: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const admin: any = supabaseAdmin;
    await exigirAdmin(context, admin);
    // Pedidos antigos guardam nome e preço próprios (produto_id vira nulo), então apagar é seguro.
    const { error } = await admin.from("loja_produtos").delete().eq("id", data.id);
    if (error) throw error;
    return { ok: true as const };
  });

export const lojaAdicionarImagemFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z.object({ produtoId: z.string().uuid(), dados: z.string().startsWith("data:image/jpeg;base64,").max(900_000) }).parse(d),
  )
  .handler(async ({ data, context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const admin: any = supabaseAdmin;
    await exigirAdmin(context, admin);
    const { count } = await admin.from("loja_imagens").select("id", { count: "exact", head: true }).eq("produto_id", data.produtoId);
    if ((count ?? 0) >= MAX_IMAGENS_POR_PRODUTO) throw new Error(`No máximo ${MAX_IMAGENS_POR_PRODUTO} fotos por produto.`);
    const { data: criada, error } = await admin.from("loja_imagens").insert({ produto_id: data.produtoId, ordem: count ?? 0, dados: data.dados }).select("id").single();
    if (error) throw error;
    return { id: String((criada as any).id) };
  });

export const lojaRemoverImagemFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ id: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const admin: any = supabaseAdmin;
    await exigirAdmin(context, admin);
    const { error } = await admin.from("loja_imagens").delete().eq("id", data.id);
    if (error) throw error;
    return { ok: true as const };
  });

export const lojaAdminPedidosFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { codigoDoPedido } = await import("@/lib/loja");
    const admin: any = supabaseAdmin;
    await exigirAdmin(context, admin);
    const { data, error } = await admin
      .from("loja_pedidos")
      .select("id, nome, telefone, email, total, status, created_at, pago_em, loja_pedido_itens(nome, tamanho, quantidade, preco_unitario)")
      .order("created_at", { ascending: false })
      .limit(200);
    if (error) throw error;
    return ((data ?? []) as any[]).map((p) => ({
      id: p.id as string,
      codigo: codigoDoPedido(p.id),
      nome: p.nome as string,
      telefone: p.telefone as string,
      email: (p.email ?? null) as string | null,
      total: Number(p.total),
      status: p.status as string,
      criadoEm: p.created_at as string,
      itens: ((p.loja_pedido_itens ?? []) as any[]).map((i) => ({ nome: i.nome as string, tamanho: (i.tamanho ?? null) as string | null, quantidade: Number(i.quantidade), preco: Number(i.preco_unitario) })),
    }));
  });

export const lojaMarcarEntregueFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ id: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const admin: any = supabaseAdmin;
    await exigirAdmin(context, admin);
    // Só pedido pago vira entregue.
    const { error } = await admin.from("loja_pedidos").update({ status: "entregue" }).eq("id", data.id).eq("status", "pago");
    if (error) throw error;
    return { ok: true as const };
  });

/** Faturamento da loja: só pedidos da loja (`loja_pedidos`), nunca o financeiro da academia (`charges`). */
export const lojaFaturamentoFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { resumirFaturamento } = await import("@/lib/loja");
    const { brtParts } = await import("@/lib/brt");
    const admin: any = supabaseAdmin;
    await exigirAdmin(context, admin);
    const { data, error } = await admin.from("loja_pedidos").select("status, total, pago_em").limit(20000);
    if (error) throw error;
    const linhas = ((data ?? []) as any[]).map((p) => ({ status: p.status as string, total: Number(p.total), pagoEm: (p.pago_em ?? null) as string | null }));
    return resumirFaturamento(linhas, brtParts(new Date()).todayISO);
  });
