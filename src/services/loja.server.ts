// +Progressive Shop: vitrine, pedido com PIX e baixa pelo webhook do Asaas. Só servidor.
// O pedido NUNCA entra em `charges` (nada de matrícula, presença ou régua): o Asaas o identifica por `loja:<id do pedido>`.
import type { SupabaseClient } from "@supabase/supabase-js";
import { isValidCPF } from "@/lib/format";
import { aplicarOfertas, centavos, codigoDoPedido, opcoesDaEstampa, PedidoInvalido, validarItens, type CorDaEstampa, type ModeloDaEstampa, type Genero, type ItemPedido, type ProdutoLoja } from "@/lib/loja";
import { emailValido, normalizarTelefone } from "@/lib/whatsapp";
import { deCentavos, EnderecoInvalido, ehDaYouDraw, itensParaYouDraw, lerSkus, skuDoTamanho, validarEndereco, type Endereco, type SkusYouDraw } from "@/lib/youdraw";
import { enviarPedidoParaYouDraw, ErroYouDraw, type YouDrawApi } from "./youdraw.server";
import { textoDoAviso } from "@/lib/loja-aviso";
import type { AvisarDono } from "./loja-aviso.server";

type Linha = Record<string, any>;

export const PREFIXO_REFERENCIA = "loja:";
export const ehReferenciaLoja = (ref: unknown): ref is string => typeof ref === "string" && ref.startsWith(PREFIXO_REFERENCIA);

export interface ProdutoVitrine {
  id: string;
  slug: string;
  nome: string;
  categoria: string;
  descricao: string | null;
  preco: number;
  /** Valor antigo (riscado) quando o produto está em oferta; `preco` é o que se paga. */
  precoOriginal: number | null;
  tamanhos: string[];
  tamanhosEsgotados: string[];
  esgotado: boolean;
  /** Fabricado e entregue em casa pela YouDraw (o cliente não vê a YouDraw); senão, retirada na academia. */
  entregaEmCasa: boolean;
  /** Produtos com a mesma estampa são cores dela: a vitrine os agrupa e a página do produto deixa escolher a cor. */
  estampa: string | null;
  cor: string | null;
  corHex: string | null;
  /** Modelo da peça (camiseta, moletom...) dentro da estampa; nulo = estampa sem modelos. */
  modelo: string | null;
  imagens: string[]; // ids; a imagem vem de /api/public/loja-imagem/<id>
}

/** Página do produto: além dele, as cores da mesma estampa (inclusive ele), na ordem da loja. */
export interface ProdutoComCores extends ProdutoVitrine {
  /** Cores do mesmo modelo do produto. */
  cores: CorDaEstampa[];
  /** Modelos da estampa (vazio quando a estampa não tem modelos). */
  modelos: ModeloDaEstampa[];
  /** Troca entre Feminino e Masculino (vazio quando a estampa tem só um). */
  generos: Array<{ genero: Genero; rotulo: string; slug: string; atual: boolean }>;
}

const CAMPOS_BASE = "id, slug, nome, categoria, descricao, preco, tamanhos, tamanhos_esgotados, esgotado, ordem, youdraw_skus, estampa, cor, cor_hex";
const CAMPOS_MODELO = `${CAMPOS_BASE}, modelo`;
const CAMPOS = `${CAMPOS_MODELO}, preco_original`;

/**
 * A coluna `modelo` vem de uma migration. Enquanto ela não foi aplicada a consulta com `modelo` falha (42703): repete sem
 * a coluna, para a loja nunca sair do ar por causa dela.
 */
async function comFallbackDeModelo<R extends { error: { code?: string } | null }>(consulta: (campos: string) => PromiseLike<R>): Promise<R> {
  // As colunas `modelo` e `preco_original` vêm de migrations: faltando uma, repete só com as que existem.
  for (const campos of [CAMPOS, CAMPOS_MODELO]) {
    const r = await consulta(campos);
    if (r.error?.code !== "42703") return r;
  }
  return consulta(CAMPOS_BASE);
}

/**
 * As ofertas da loja estão ligadas? Chave única em `loja_config` (a administração liga e desliga). Qualquer problema (tabela ainda
 * não criada, erro de leitura, sem linha) conta como LIGADAS: a loja continua exatamente como era e nunca sai do ar por isso.
 */
export async function ofertasLigadas(admin: SupabaseClient): Promise<boolean> {
  try {
    const { data, error } = await admin.from("loja_config").select("ofertas_ativas").eq("id", true).maybeSingle();
    if (error) return true;
    return (data as Linha | null)?.["ofertas_ativas"] !== false;
  } catch {
    return true;
  }
}

async function imagensPorProduto(admin: SupabaseClient, ids: string[]): Promise<Map<string, string[]>> {
  const mapa = new Map<string, string[]>();
  if (ids.length === 0) return mapa;
  // Só id e ordem: `dados` é pesado e não vai para a vitrine.
  const { data, error } = await admin.from("loja_imagens").select("id, produto_id, ordem").in("produto_id", ids).order("ordem").order("created_at");
  if (error) throw error;
  for (const i of (data ?? []) as Linha[]) mapa.set(i["produto_id"], [...(mapa.get(i["produto_id"]) ?? []), i["id"]]);
  return mapa;
}

const paraVitrine = (p: Linha, imagens: Map<string, string[]>, ofertas: boolean): ProdutoVitrine => ({
  id: p["id"],
  slug: p["slug"],
  nome: p["nome"],
  categoria: p["categoria"],
  descricao: p["descricao"] ?? null,
  ...aplicarOfertas(Number(p["preco"]), p["preco_original"] == null ? null : Number(p["preco_original"]), ofertas),
  tamanhos: p["tamanhos"] ?? [],
  tamanhosEsgotados: p["tamanhos_esgotados"] ?? [],
  esgotado: !!p["esgotado"],
  entregaEmCasa: ehDaYouDraw(lerSkus(p["youdraw_skus"])),
  estampa: p["estampa"] ?? null,
  cor: p["cor"] ?? null,
  corHex: p["cor_hex"] ?? null,
  modelo: p["modelo"] ?? null,
  imagens: imagens.get(p["id"]) ?? [],
});

export async function listarVitrine(admin: SupabaseClient): Promise<ProdutoVitrine[]> {
  const { data, error } = await comFallbackDeModelo((campos) => admin.from("loja_produtos").select(campos).eq("ativo", true).order("ordem").order("created_at", { ascending: false }));
  if (error) throw error;
  const linhas = (data ?? []) as Linha[];
  const imagens = await imagensPorProduto(admin, linhas.map((l) => l["id"]));
  const ofertas = await ofertasLigadas(admin);
  return linhas.map((l) => paraVitrine(l, imagens, ofertas));
}

export async function produtoPorSlug(admin: SupabaseClient, slug: string): Promise<ProdutoComCores | null> {
  if (!/^[a-z0-9-]{1,60}$/.test(slug)) return null;
  const { data, error } = await comFallbackDeModelo((campos) => admin.from("loja_produtos").select(campos).eq("slug", slug).eq("ativo", true).maybeSingle());
  if (error) throw error;
  if (!data) return null;
  const imagens = await imagensPorProduto(admin, [(data as Linha)["id"]]);
  const ofertas = await ofertasLigadas(admin);
  const produto = paraVitrine(data as Linha, imagens, ofertas);
  let irmaos: Linha[] = [data as Linha];
  if (produto.estampa) {
    const r = await comFallbackDeModelo((campos) =>
      admin
        .from("loja_produtos")
        .select(campos)
        .eq("estampa", produto.estampa)
        .eq("ativo", true)
        .order("ordem")
        .order("created_at", { ascending: false }),
    );
    if (r.error) throw r.error;
    if ((r.data ?? []).length > 0) irmaos = r.data as Linha[];
  }
  const comoOpcao = (l: Linha) => ({ slug: l["slug"], nome: l["nome"], estampa: l["estampa"] ?? null, cor: l["cor"] ?? null, corHex: l["cor_hex"] ?? null, esgotado: !!l["esgotado"], modelo: l["modelo"] ?? null, ...aplicarOfertas(Number(l["preco"]), l["preco_original"] == null ? null : Number(l["preco_original"]), ofertas), categoria: l["categoria"] ?? null });
  const { cores, modelos, generos } = opcoesDaEstampa(comoOpcao(data as Linha), irmaos.map(comoOpcao));
  return { ...produto, cores, modelos, generos };
}

/** Imagem em binário para a rota pública (o id é um UUID, impossível de listar). */
export async function lerImagem(admin: SupabaseClient, id: string): Promise<{ tipo: string; bytes: Buffer } | null> {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  const { data, error } = await admin.from("loja_imagens").select("dados").eq("id", id).maybeSingle();
  if (error) throw error;
  const dados = (data as Linha | null)?.["dados"];
  if (typeof dados !== "string") return null;
  const m = /^data:(image\/jpeg);base64,(.+)$/.exec(dados);
  return m ? { tipo: m[1]!, bytes: Buffer.from(m[2]!, "base64") } : null;
}

export interface DadosComprador {
  nome: string;
  cpf: string;
  telefone: string;
  email?: string | null;
}

export interface AsaasLoja {
  getOrCreateCustomer(d: { name: string; cpfCnpj: string; email: string | undefined; mobilePhone: string | undefined }): Promise<{ id: string }>;
  createPayment(d: { customer: string; billingType: "PIX"; value: number; dueDate: string; description: string; externalReference: string }): Promise<{
    id: string;
    pixQrCode?: string | null;
    pixCopyPaste?: string | null;
    invoiceUrl?: string | null;
  }>;
  deletePayment(id: string): Promise<unknown>;
}

export interface PedidoCriado {
  pedidoId: string;
  codigo: string;
  total: number;
  frete: number;
  prazoDias: number | null;
  entrega: "retirada" | "domicilio";
  paymentId: string;
  pixQrCode: string | null;
  pixCopyPaste: string | null;
  invoiceUrl: string | null;
}

// ---------------------------------------------------------------- entrega em casa (YouDraw)

export interface Entrega {
  entrega: "retirada" | "domicilio";
  endereco: Endereco | null;
  frete: number;
  prazoDias: number | null;
  /** SKU da YouDraw de cada item validado (mesma posição); `null` = item de retirada. */
  skus: Array<string | null>;
}

/** Erro da YouDraw na cotação, em texto para o cliente (nunca cita a YouDraw). */
function freteIndisponivel(e: unknown): PedidoInvalido {
  if (e instanceof ErroYouDraw && e.codigo === "unsupported_postal_code") return new PedidoInvalido("Ainda não entregamos nesse CEP.");
  console.error("[loja] cotação de frete falhou:", (e as Error).message);
  return new PedidoInvalido("Não consegui calcular o frete agora. Tente de novo em instantes.");
}

/**
 * Decide a entrega do pedido: itens ligados à YouDraw vão para casa (endereço obrigatório, frete cotado AGORA no servidor);
 * os demais continuam com retirada na academia.
 */
export async function prepararEntrega(
  yd: YouDrawApi | null,
  itens: Array<{ produtoId: string; tamanho: string | null; quantidade: number; nome: string }>,
  skusPorProduto: Map<string, SkusYouDraw>,
  enderecoBruto: Partial<Record<keyof Endereco, unknown>> | null | undefined,
): Promise<Entrega> {
  const skus = itens.map((i) => {
    const mapa = skusPorProduto.get(i.produtoId) ?? {};
    if (!ehDaYouDraw(mapa)) return null;
    const sku = skuDoTamanho(mapa, i.tamanho);
    if (!sku) throw new PedidoInvalido(`${i.nome}${i.tamanho ? ` no tamanho ${i.tamanho}` : ""} está indisponível no momento.`);
    return sku;
  });
  if (skus.every((s) => s === null)) return { entrega: "retirada", endereco: null, frete: 0, prazoDias: null, skus };

  let endereco: Endereco;
  try {
    endereco = validarEndereco(enderecoBruto ?? {});
  } catch (e) {
    if (e instanceof EnderecoInvalido) throw new PedidoInvalido(e.message);
    throw e;
  }
  if (!yd) throw new PedidoInvalido("A entrega em casa está indisponível no momento.");
  const paraCotar = itensParaYouDraw(itens.flatMap((i, n) => (skus[n] ? [{ sku: skus[n]!, quantidade: i.quantidade }] : [])));
  try {
    const c = await yd.cotarFrete(endereco.cep, paraCotar);
    return { entrega: "domicilio", endereco, frete: deCentavos(c.valorCentavos), prazoDias: c.prazoDias, skus };
  } catch (e) {
    throw freteIndisponivel(e);
  }
}

async function skusDosProdutos(admin: SupabaseClient, ids: string[]): Promise<Map<string, SkusYouDraw>> {
  const { data, error } = await admin.from("loja_produtos").select("id, youdraw_skus").in("id", ids);
  if (error) throw error;
  return new Map(((data ?? []) as Linha[]).map((p) => [String(p["id"]), lerSkus(p["youdraw_skus"])]));
}

/** Cotação para mostrar no checkout. O valor que vale é o recotado em `criarPedido`. */
export async function cotarFreteLoja(
  deps: { admin: SupabaseClient; youdraw: YouDrawApi | null },
  cep: string,
  itens: ItemPedido[],
): Promise<{ frete: number; prazoDias: number | null; entregaEmCasa: boolean }> {
  const ids = [...new Set(itens.map((i) => i.produtoId))];
  const skus = await skusDosProdutos(deps.admin, ids);
  const comNome = itens.map((i) => ({ ...i, nome: "Um produto" }));
  if (comNome.every((i) => !ehDaYouDraw(skus.get(i.produtoId) ?? {}))) return { frete: 0, prazoDias: null, entregaEmCasa: false };
  const cepLimpo = cep.replace(/\D/g, "");
  if (!/^\d{8}$/.test(cepLimpo)) throw new PedidoInvalido("CEP inválido.");
  if (!deps.youdraw) throw new PedidoInvalido("A entrega em casa está indisponível no momento.");
  const lista = comNome.flatMap((i) => {
    const sku = skuDoTamanho(skus.get(i.produtoId) ?? {}, i.tamanho);
    return sku ? [{ sku, quantidade: i.quantidade }] : [];
  });
  if (lista.length === 0) throw new PedidoInvalido("Escolha o tamanho dos produtos.");
  try {
    const c = await deps.youdraw.cotarFrete(cepLimpo, itensParaYouDraw(lista));
    return { frete: deCentavos(c.valorCentavos), prazoDias: c.prazoDias, entregaEmCasa: true };
  } catch (e) {
    throw freteIndisponivel(e);
  }
}

export async function criarPedido(
  deps: { admin: SupabaseClient; asaas: AsaasLoja; hoje: string; youdraw?: YouDrawApi | null },
  comprador: DadosComprador,
  itens: ItemPedido[],
  endereco?: Partial<Record<keyof Endereco, unknown>> | null,
): Promise<PedidoCriado> {
  const { admin, asaas } = deps;
  const nome = comprador.nome.trim().replace(/\s+/g, " ");
  if (nome.length < 3) throw new PedidoInvalido("Informe seu nome completo.");
  if (!isValidCPF(comprador.cpf)) throw new PedidoInvalido("CPF inválido.");
  const telefone = normalizarTelefone(comprador.telefone);
  if (!telefone) throw new PedidoInvalido("Informe um WhatsApp válido, com DDD.");
  const email = comprador.email?.trim() || null;
  if (email && !emailValido(email)) throw new PedidoInvalido("E-mail inválido.");

  // Catálogo REAL: preço, ativo e estoque nunca vêm do navegador.
  const ids = [...new Set(itens.map((i) => i.produtoId))];
  const lerCatalogo = (campos: string) => admin.from("loja_produtos").select(campos).in("id", ids);
  const base = "id, nome, preco, ativo, esgotado, tamanhos, tamanhos_esgotados, youdraw_skus";
  let { data: produtos, error: eProd } = await lerCatalogo(`${base}, preco_original`);
  // `preco_original` vem de uma migration: se ainda não existe (42703), cobra pelo preço normal em vez de derrubar o pedido.
  if (eProd?.code === "42703") ({ data: produtos, error: eProd } = await lerCatalogo(base));
  if (eProd) throw eProd;
  // Preço de verdade: com as ofertas desligadas o produto é cobrado pelo valor original (igual ao que a vitrine mostra).
  const ofertas = await ofertasLigadas(admin);
  const catalogo = new Map<string, ProdutoLoja>(((produtos ?? []) as Linha[]).map((p) => [p["id"], { ...(p as any), preco: aplicarOfertas(Number(p["preco"]), p["preco_original"] == null ? null : Number(p["preco_original"]), ofertas).preco }]));
  const { itens: validados, total: totalItens } = validarItens(itens, catalogo);
  if (totalItens < 5) throw new PedidoInvalido("O pedido mínimo é de R$ 5,00.");

  // Entrega em casa: frete recotado aqui, nunca o valor que o navegador mostrou.
  const skusPorProduto = new Map(((produtos ?? []) as Linha[]).map((p) => [String(p["id"]), lerSkus(p["youdraw_skus"])]));
  const entrega = await prepararEntrega(
    deps.youdraw ?? null,
    validados.map((v) => ({ produtoId: v.produto.id, tamanho: v.tamanho, quantidade: v.quantidade, nome: v.produto.nome })),
    skusPorProduto,
    endereco,
  );
  const total = centavos(totalItens + entrega.frete);

  const cpf = comprador.cpf.replace(/\D/g, "");
  const { data: pedido, error: eIns } = await admin
    .from("loja_pedidos")
    .insert({ nome, cpf, telefone, email, total, entrega: entrega.entrega, endereco: entrega.endereco, frete: entrega.frete, prazo_dias: entrega.prazoDias })
    .select("id")
    .single();
  if (eIns || !pedido) throw eIns ?? new Error("Pedido não criado");
  const pedidoId = String((pedido as Linha)["id"]);

  let paymentId: string | null = null;
  try {
    const { error: eItens } = await admin.from("loja_pedido_itens").insert(
      validados.map((v, n) => ({ pedido_id: pedidoId, produto_id: v.produto.id, nome: v.produto.nome, tamanho: v.tamanho, quantidade: v.quantidade, preco_unitario: v.produto.preco, youdraw_sku: entrega.skus[n] ?? null })),
    );
    if (eItens) throw eItens;

    const cliente = await asaas.getOrCreateCustomer({ name: nome, cpfCnpj: cpf, email: email ?? undefined, mobilePhone: telefone.replace(/^55/, "") });
    const pag = await asaas.createPayment({
      customer: cliente.id,
      billingType: "PIX",
      value: total,
      dueDate: deps.hoje,
      description: `+Progressive Shop · pedido ${codigoDoPedido(pedidoId)}`,
      externalReference: `${PREFIXO_REFERENCIA}${pedidoId}`,
    });
    paymentId = pag.id;
    const { error: eUp } = await admin.from("loja_pedidos").update({ asaas_payment_id: pag.id }).eq("id", pedidoId);
    if (eUp) throw eUp;
    return { pedidoId, codigo: codigoDoPedido(pedidoId), total, frete: entrega.frete, prazoDias: entrega.prazoDias, entrega: entrega.entrega, paymentId: pag.id, pixQrCode: pag.pixQrCode ?? null, pixCopyPaste: pag.pixCopyPaste ?? null, invoiceUrl: pag.invoiceUrl ?? null };
  } catch (e) {
    // Desfaz: sem pedido gravado, a cobrança no Asaas não pode ficar valendo.
    if (paymentId) await asaas.deletePayment(paymentId).catch((err) => console.error("[loja] cobrança órfã no Asaas:", paymentId, (err as Error).message));
    await admin.from("loja_pedidos").delete().eq("id", pedidoId);
    throw e;
  }
}

const ID_PAGAMENTO = /^pay_[A-Za-z0-9]{4,50}$/;

/** Situação do pedido para a tela de pagamento. O id do pagamento (difícil de adivinhar) faz o papel de senha; devolve só o status. */
export async function consultarPedido(
  admin: SupabaseClient,
  paymentId: string,
): Promise<{ status: "pago" | "pendente" | "cancelado" | "desconhecido"; codigo: string | null; entrega: "retirada" | "domicilio" | null }> {
  if (!ID_PAGAMENTO.test(paymentId)) return { status: "desconhecido", codigo: null, entrega: null };
  const { data, error } = await admin.from("loja_pedidos").select("id, status, entrega").eq("asaas_payment_id", paymentId).maybeSingle();
  if (error) throw error;
  const l = data as Linha | null;
  if (!l) return { status: "desconhecido", codigo: null, entrega: null };
  const status = l["status"] === "pago" || l["status"] === "entregue" ? "pago" : l["status"] === "cancelado" ? "cancelado" : "pendente";
  return { status, codigo: codigoDoPedido(String(l["id"])), entrega: l["entrega"] === "domicilio" ? "domicilio" : "retirada" };
}

/** Monta e envia a mensagem de "pedido pago" ao dono. Falha só vira log: o pedido e o webhook já estão resolvidos. */
async function avisarDonoDoPedido(admin: SupabaseClient, pedidoId: string, avisar: AvisarDono): Promise<void> {
  try {
    const { data: itens } = await admin.from("loja_pedido_itens").select("nome, tamanho, quantidade, preco_unitario").eq("pedido_id", pedidoId);
    const completo = await admin
      .from("loja_pedidos")
      .select("id, nome, total, frete, entrega, endereco, youdraw_pedido_id, youdraw_codigo, youdraw_custo, youdraw_erro")
      .eq("id", pedidoId)
      .maybeSingle();
    let p = completo.data as Linha | null;
    // Banco sem as colunas da YouDraw (migration ainda não aplicada): avisa mesmo assim, só com o básico.
    if (completo.error || !p) {
      const basico = await admin.from("loja_pedidos").select("id, nome, total").eq("id", pedidoId).maybeSingle();
      p = basico.data as Linha | null;
    }
    if (!p) return;
    const domicilio = p["entrega"] === "domicilio";
    const endereco = (p["endereco"] ?? null) as { cidade?: string; uf?: string } | null;
    const texto = textoDoAviso({
      codigo: codigoDoPedido(pedidoId),
      nome: String(p["nome"] ?? "Cliente"),
      total: Number(p["total"] ?? 0),
      frete: Number(p["frete"] ?? 0),
      entrega: domicilio ? "domicilio" : "retirada",
      cidade: endereco?.cidade ?? null,
      uf: endereco?.uf ?? null,
      itens: ((itens ?? []) as Linha[]).map((i) => ({ nome: String(i["nome"]), tamanho: (i["tamanho"] as string | null) ?? null, quantidade: Number(i["quantidade"]), preco: Number(i["preco_unitario"]) })),
      ...(domicilio
        ? {
            youdraw: {
              enviado: !!p["youdraw_pedido_id"],
              codigo: (p["youdraw_codigo"] as string | null) ?? null,
              custo: p["youdraw_custo"] == null ? null : Number(p["youdraw_custo"]),
              erro: (p["youdraw_erro"] as string | null) ?? null,
            },
          }
        : {}),
    });
    await avisar(texto, `loja-pago-${pedidoId}`);
  } catch (e) {
    console.error("[loja] não consegui avisar o dono do pedido pago:", pedidoId, e instanceof Error ? e.message : e);
  }
}

/**
 * Evento do Asaas que diz respeito à loja. `true` = era da loja (tratado, o webhook não segue para mensalidades);
 * `false` = não é, o webhook segue o caminho de sempre.
 */
export async function tratarEventoLoja(admin: SupabaseClient, evento: string, pagamento: Linha | null | undefined, youdraw: YouDrawApi | null = null, avisarDono: AvisarDono | null = null): Promise<boolean> {
  if (!pagamento || !ehReferenciaLoja(pagamento["externalReference"])) return false;
  const pedidoId = String(pagamento["externalReference"]).slice(PREFIXO_REFERENCIA.length);

  switch (evento) {
    case "PAYMENT_RECEIVED":
    case "PAYMENT_CONFIRMED": {
      // Só sai de "aguardando": evento repetido não desfaz uma entrega.
      const { data, error } = await admin
        .from("loja_pedidos")
        .update({ status: "pago", pago_em: new Date().toISOString() })
        .eq("id", pedidoId)
        .eq("status", "aguardando_pagamento")
        .select("id, entrega");
      if (error) throw error;
      // Entrega em casa: o pedido segue para a YouDraw fabricar e entregar. Uma falha aqui nunca derruba o webhook do Asaas
      // (fica em `youdraw_erro` e a administração reenvia; a Idempotency-Key fixa impede duplicar).
      const mudou = ((data ?? []) as Linha[])[0];
      if (mudou && mudou["entrega"] === "domicilio") await enviarPedidoParaYouDraw(admin, youdraw, pedidoId);
      // Aviso ao dono (WhatsApp): só na PRIMEIRA vez que o pedido vira "pago" (webhook repetido não avisa de novo) e DEPOIS de tentar a
      // YouDraw, para a mensagem já dizer se o pedido foi criado e quanto repassar. Nunca derruba o webhook do Asaas.
      if (mudou && avisarDono) await avisarDonoDoPedido(admin, pedidoId, avisarDono);
      break;
    }
    case "PAYMENT_DELETED":
    case "PAYMENT_REFUNDED": {
      const { error } = await admin.from("loja_pedidos").update({ status: "cancelado" }).eq("id", pedidoId).eq("status", "aguardando_pagamento");
      if (error) throw error;
      // Estorno de pedido JÁ PAGO: sai do faturamento e de "separar/entregar", e o dono é avisado (se já foi para a
      // YouDraw, a produção precisa ser cancelada por lá).
      if (evento === "PAYMENT_REFUNDED") {
        const { data: estornado, error: eEst } = await admin
          .from("loja_pedidos")
          .update({ status: "cancelado" })
          .eq("id", pedidoId)
          .in("status", ["pago", "entregue"])
          .select("id, nome, total, youdraw_pedido_id");
        if (eEst) throw eEst;
        const p = ((estornado ?? []) as Linha[])[0];
        if (p) {
          console.error("[loja] pedido pago foi ESTORNADO no Asaas:", pedidoId);
          if (avisarDono) {
            const valor = Number(p["total"] ?? 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
            const texto =
              `*Estorno na +Progressive Shop* (#${codigoDoPedido(pedidoId)})\n\n` +
              `O pagamento de ${String(p["nome"] ?? "cliente")} (${valor}) foi estornado e o pedido foi cancelado.` +
              (p["youdraw_pedido_id"] ? "\nO pedido já tinha ido para a produção: cancele também lá." : "");
            await avisarDono(texto, `estorno:${pedidoId}`).catch((e) => console.error("[loja] aviso de estorno falhou:", e));
          }
        }
      }
      break;
    }
    // PAYMENT_OVERDUE: o PIX do pedido vence no dia; quem pagar depois ainda é reconhecido por RECEIVED.
  }
  return true;
}
