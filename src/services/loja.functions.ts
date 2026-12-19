import { createServerFn } from "@tanstack/react-start";
import { getRequest } from "@tanstack/react-start/server";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { MAX_IMAGENS_POR_PRODUTO, slugificar } from "@/lib/loja";
import { lerSkus, SEM_TAMANHO } from "@/lib/youdraw";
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

const itensDoCarrinho = z
  .array(z.object({ produtoId: z.string().uuid(), tamanho: z.string().max(20).nullable(), quantidade: z.number().int().min(1).max(10) }))
  .min(1)
  .max(20);

/** Endereço de entrega (itens fabricados pela YouDraw). Conferido de novo em `validarEndereco` no servidor. */
const enderecoEntrada = z.object({
  cep: z.string().max(12),
  rua: z.string().max(200),
  numero: z.string().max(20),
  complemento: z.string().max(120).nullable().optional(),
  bairro: z.string().max(120),
  cidade: z.string().max(120),
  uf: z.string().max(2),
});

const fretePorIp = new LimitadorDeTentativas(60, 10 * 60_000);

/** Frete para mostrar no checkout (o pedido recota no servidor; este valor é só informativo). */
export const cotarFreteLojaFn = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) => z.object({ cep: z.string().min(8).max(12), itens: itensDoCarrinho }).parse(d))
  .handler(async ({ data }) => {
    if (!fretePorIp.tentar(ipDaRequisicao())) return { ok: false as const, erro: "Muitas consultas. Aguarde alguns minutos." };
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { PedidoInvalido } = await import("@/lib/loja");
    const { cotarFreteLoja } = await import("./loja.server");
    const { youdrawDoAmbiente } = await import("./youdraw.server");
    try {
      const r = await cotarFreteLoja({ admin: supabaseAdmin, youdraw: youdrawDoAmbiente(await (await import("@/services/integracoes.server")).envDaAcademia()) }, data.cep, data.itens);
      return { ok: true as const, ...r };
    } catch (e) {
      if (e instanceof PedidoInvalido) return { ok: false as const, erro: e.message };
      console.error("[loja] falha ao cotar frete:", (e as Error).message);
      return { ok: false as const, erro: "Não consegui calcular o frete agora." };
    }
  });

export const criarPedidoLojaFn = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) =>
    z
      .object({
        nome: z.string().min(3).max(120),
        cpf: z.string().min(11).max(14),
        telefone: z.string().min(8).max(25),
        email: z.string().max(255).optional(),
        itens: itensDoCarrinho,
        endereco: enderecoEntrada.nullable().optional(),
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
    const { youdrawDoAmbiente } = await import("./youdraw.server");
    try {
      const r = await criarPedido(
        { admin: supabaseAdmin, asaas: AsaasClient as never, hoje: brtParts(new Date()).todayISO, youdraw: youdrawDoAmbiente(await (await import("@/services/integracoes.server")).envDaAcademia()) },
        { nome: data.nome, cpf: data.cpf, telefone: data.telefone, email: data.email ?? null },
        data.itens,
        data.endereco ?? null,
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
    const base = "id, slug, nome, categoria, descricao, preco, tamanhos, tamanhos_esgotados, esgotado, ativo, ordem, youdraw_skus, estampa, cor, cor_hex";
    const consultar = (campos: string) => admin.from("loja_produtos").select(`${campos}, loja_imagens(id, ordem)`).order("ordem").order("created_at", { ascending: false });
    // Colunas `modelo` e `preco_original` vêm de migrations: faltando alguma (42703), lista só com as que existem.
    let { data, error } = await consultar(`${base}, modelo, preco_original`);
    if (error?.code === "42703") ({ data, error } = await consultar(`${base}, modelo`));
    if (error?.code === "42703") ({ data, error } = await consultar(base));
    if (error) throw error;
    return ((data ?? []) as any[]).map((p) => ({
      id: p.id as string,
      slug: p.slug as string,
      nome: p.nome as string,
      categoria: p.categoria as string,
      descricao: (p.descricao ?? null) as string | null,
      preco: Number(p.preco),
      precoOriginal: p.preco_original == null ? null : Number(p.preco_original),
      tamanhos: (p.tamanhos ?? []) as string[],
      tamanhosEsgotados: (p.tamanhos_esgotados ?? []) as string[],
      esgotado: !!p.esgotado,
      ativo: !!p.ativo,
      ordem: Number(p.ordem),
      youdrawSkus: lerSkus(p.youdraw_skus),
      estampa: (p.estampa ?? null) as string | null,
      cor: (p.cor ?? null) as string | null,
      corHex: (p.cor_hex ?? null) as string | null,
      modelo: (p.modelo ?? null) as string | null,
      imagens: ((p.loja_imagens ?? []) as Array<{ id: string; ordem: number }>).sort((a, b) => a.ordem - b.ordem).map((i) => i.id),
    }));
  });

/** Estado das ofertas da loja (ligadas = preço promocional com o original riscado; desligadas = todos voltam ao valor original). */
export const lojaOfertasFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const admin: any = supabaseAdmin;
    await exigirAdmin(context, admin);
    const { ofertasLigadas } = await import("./loja.server");
    return { ligadas: await ofertasLigadas(admin) };
  });

export const lojaDefinirOfertasFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ ligadas: z.boolean() }).parse(d))
  .handler(async ({ data, context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const admin: any = supabaseAdmin;
    await exigirAdmin(context, admin);
    const { error } = await admin.from("loja_config").upsert({ id: true, ofertas_ativas: data.ligadas, updated_at: new Date().toISOString(), updated_by: context.userId }, { onConflict: "academia_id,id" });
    if (error) {
      console.error("[loja] falha ao mudar as ofertas:", error.message);
      throw new Error("Não consegui mudar as ofertas agora. Se continuar, a migration da loja_config ainda não foi aplicada.");
    }
    return { ligadas: data.ligadas };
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
        /** Valor antigo riscado (oferta). Nulo = sem oferta; precisa ser maior que o preço. Sem o campo no pedido, fica como está. */
        precoOriginal: z.number().min(5).max(100000).nullable().optional(),
        tamanhos: z.array(tamanho).max(15),
        tamanhosEsgotados: z.array(tamanho).max(15),
        esgotado: z.boolean(),
        ativo: z.boolean(),
        ordem: z.number().int().min(-9999).max(9999),
        /** Tamanho -> SKU da YouDraw (vazio = produto da academia, retirada). */
        youdrawSkus: z.record(z.string().max(12), z.string().trim().max(120)).optional(),
        /** Cores da mesma estampa aparecem juntas na loja. Sem estes campos no pedido, ficam como estão. */
        estampa: z.string().trim().max(120).nullable().optional(),
        cor: z.string().trim().max(40).nullable().optional(),
        corHex: z.string().regex(/^#[0-9a-fA-F]{6}$/).nullable().optional(),
        /** Modelo da peça dentro da estampa (camiseta, moletom...). */
        modelo: z.string().trim().max(80).nullable().optional(),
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
      // Sem `youdrawSkus` no pedido, a ligação com a YouDraw fica como está. Só guarda SKU de tamanho que existe
      // no produto (ou "" se o produto não tem tamanhos).
      ...(data.youdrawSkus !== undefined
        ? {
            youdraw_skus: Object.fromEntries(
              Object.entries(lerSkus(data.youdrawSkus)).filter(([t]) => (tamanhos.length > 0 ? tamanhos.includes(t) : t === SEM_TAMANHO)),
            ),
          }
        : {}),
      ...(data.estampa !== undefined ? { estampa: data.estampa && data.estampa.length >= 2 ? data.estampa : null } : {}),
      ...(data.cor !== undefined ? { cor: data.cor || null } : {}),
      ...(data.corHex !== undefined ? { cor_hex: data.corHex || null } : {}),
      ...(data.precoOriginal !== undefined ? { preco_original: data.precoOriginal != null && data.precoOriginal > data.preco ? Math.round(data.precoOriginal * 100) / 100 : null } : {}),
      ...(data.modelo !== undefined ? { modelo: data.modelo && data.modelo.length >= 2 ? data.modelo : null } : {}),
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
      .select(
        "id, nome, telefone, email, total, status, created_at, pago_em, entrega, endereco, frete, prazo_dias, youdraw_codigo, youdraw_status, youdraw_custo, youdraw_erro, youdraw_pedido_id, rastreio_codigo, rastreio_url, rastreio_transportadora, loja_pedido_itens(nome, tamanho, quantidade, preco_unitario)",
      )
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
      entrega: (p.entrega === "domicilio" ? "domicilio" : "retirada") as "retirada" | "domicilio",
      endereco: (p.endereco ?? null) as import("@/lib/youdraw").Endereco | null,
      frete: Number(p.frete ?? 0),
      prazoDias: (p.prazo_dias ?? null) as number | null,
      youdraw: {
        enviado: !!p.youdraw_pedido_id,
        codigo: (p.youdraw_codigo ?? null) as string | null,
        status: (p.youdraw_status ?? null) as string | null,
        custo: p.youdraw_custo == null ? null : Number(p.youdraw_custo),
        erro: (p.youdraw_erro ?? null) as string | null,
      },
      rastreio: p.rastreio_codigo
        ? { codigo: p.rastreio_codigo as string, url: (p.rastreio_url ?? null) as string | null, transportadora: (p.rastreio_transportadora ?? null) as string | null }
        : null,
      itens: ((p.loja_pedido_itens ?? []) as any[]).map((i) => ({ nome: i.nome as string, tamanho: (i.tamanho ?? null) as string | null, quantidade: Number(i.quantidade), preco: Number(i.preco_unitario) })),
    }));
  });

/** Reenvia para a YouDraw um pedido pago de entrega em casa que falhou (mesma Idempotency-Key: nunca duplica). */
export const lojaReenviarYouDrawFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ id: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { enviarPedidoParaYouDraw, youdrawDoAmbiente } = await import("./youdraw.server");
    const admin: any = supabaseAdmin;
    await exigirAdmin(context, admin);
    return enviarPedidoParaYouDraw(admin, youdrawDoAmbiente(await (await import("@/services/integracoes.server")).envDaAcademia()), data.id);
  });

/** Produtos e variantes (SKUs) da conta na YouDraw, para ligar cada tamanho da loja ao SKU certo. */
export const lojaYouDrawVariantesFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { youdrawDoAmbiente } = await import("./youdraw.server");
    const admin: any = supabaseAdmin;
    await exigirAdmin(context, admin);
    const yd = youdrawDoAmbiente(await (await import("@/services/integracoes.server")).envDaAcademia());
    if (!yd) return { configurado: false as const, produtos: [] };
    const produtos = await yd.listarProdutos();
    return {
      configurado: true as const,
      produtos: produtos.map((p) => ({
        nome: p.nome,
        variantes: p.variantes
          .filter((v) => v.sku)
          .map((v) => ({ sku: v.sku as string, cor: v.color?.name ?? null, tamanho: v.size ?? null, custo: v.production_cost?.amount_cents != null ? v.production_cost.amount_cents / 100 : null })),
      })),
    };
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
