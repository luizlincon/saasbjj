// +Progressive Shop: vitrine, pedido com PIX e baixa pelo webhook do Asaas. Só servidor.
// O pedido NUNCA entra em `charges` (nada de matrícula, presença ou régua): o Asaas o identifica por `loja:<id do pedido>`.
import type { SupabaseClient } from "@supabase/supabase-js";
import { isValidCPF } from "@/lib/format";
import { codigoDoPedido, PedidoInvalido, validarItens, type ItemPedido, type ProdutoLoja } from "@/lib/loja";
import { emailValido, normalizarTelefone } from "@/lib/whatsapp";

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
  tamanhos: string[];
  tamanhosEsgotados: string[];
  esgotado: boolean;
  imagens: string[]; // ids; a imagem vem de /api/public/loja-imagem/<id>
}

const CAMPOS = "id, slug, nome, categoria, descricao, preco, tamanhos, tamanhos_esgotados, esgotado, ordem";

async function imagensPorProduto(admin: SupabaseClient, ids: string[]): Promise<Map<string, string[]>> {
  const mapa = new Map<string, string[]>();
  if (ids.length === 0) return mapa;
  // Só id e ordem: `dados` é pesado e não vai para a vitrine.
  const { data, error } = await admin.from("loja_imagens").select("id, produto_id, ordem").in("produto_id", ids).order("ordem").order("created_at");
  if (error) throw error;
  for (const i of (data ?? []) as Linha[]) mapa.set(i["produto_id"], [...(mapa.get(i["produto_id"]) ?? []), i["id"]]);
  return mapa;
}

const paraVitrine = (p: Linha, imagens: Map<string, string[]>): ProdutoVitrine => ({
  id: p["id"],
  slug: p["slug"],
  nome: p["nome"],
  categoria: p["categoria"],
  descricao: p["descricao"] ?? null,
  preco: Number(p["preco"]),
  tamanhos: p["tamanhos"] ?? [],
  tamanhosEsgotados: p["tamanhos_esgotados"] ?? [],
  esgotado: !!p["esgotado"],
  imagens: imagens.get(p["id"]) ?? [],
});

export async function listarVitrine(admin: SupabaseClient): Promise<ProdutoVitrine[]> {
  const { data, error } = await admin.from("loja_produtos").select(CAMPOS).eq("ativo", true).order("ordem").order("created_at", { ascending: false });
  if (error) throw error;
  const linhas = (data ?? []) as Linha[];
  const imagens = await imagensPorProduto(admin, linhas.map((l) => l["id"]));
  return linhas.map((l) => paraVitrine(l, imagens));
}

export async function produtoPorSlug(admin: SupabaseClient, slug: string): Promise<ProdutoVitrine | null> {
  if (!/^[a-z0-9-]{1,60}$/.test(slug)) return null;
  const { data, error } = await admin.from("loja_produtos").select(CAMPOS).eq("slug", slug).eq("ativo", true).maybeSingle();
  if (error) throw error;
  if (!data) return null;
  const imagens = await imagensPorProduto(admin, [(data as Linha)["id"]]);
  return paraVitrine(data as Linha, imagens);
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
  paymentId: string;
  pixQrCode: string | null;
  pixCopyPaste: string | null;
  invoiceUrl: string | null;
}

export async function criarPedido(
  deps: { admin: SupabaseClient; asaas: AsaasLoja; hoje: string },
  comprador: DadosComprador,
  itens: ItemPedido[],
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
  const { data: produtos, error: eProd } = await admin.from("loja_produtos").select("id, nome, preco, ativo, esgotado, tamanhos, tamanhos_esgotados").in("id", ids);
  if (eProd) throw eProd;
  const catalogo = new Map<string, ProdutoLoja>(((produtos ?? []) as Linha[]).map((p) => [p["id"], { ...(p as any), preco: Number(p["preco"]) }]));
  const { itens: validados, total } = validarItens(itens, catalogo);
  if (total < 5) throw new PedidoInvalido("O pedido mínimo é de R$ 5,00.");

  const cpf = comprador.cpf.replace(/\D/g, "");
  const { data: pedido, error: eIns } = await admin
    .from("loja_pedidos")
    .insert({ nome, cpf, telefone, email, total })
    .select("id")
    .single();
  if (eIns || !pedido) throw eIns ?? new Error("Pedido não criado");
  const pedidoId = String((pedido as Linha)["id"]);

  let paymentId: string | null = null;
  try {
    const { error: eItens } = await admin.from("loja_pedido_itens").insert(
      validados.map((v) => ({ pedido_id: pedidoId, produto_id: v.produto.id, nome: v.produto.nome, tamanho: v.tamanho, quantidade: v.quantidade, preco_unitario: v.produto.preco })),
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
    return { pedidoId, codigo: codigoDoPedido(pedidoId), total, paymentId: pag.id, pixQrCode: pag.pixQrCode ?? null, pixCopyPaste: pag.pixCopyPaste ?? null, invoiceUrl: pag.invoiceUrl ?? null };
  } catch (e) {
    // Desfaz: sem pedido gravado, a cobrança no Asaas não pode ficar valendo.
    if (paymentId) await asaas.deletePayment(paymentId).catch((err) => console.error("[loja] cobrança órfã no Asaas:", paymentId, (err as Error).message));
    await admin.from("loja_pedidos").delete().eq("id", pedidoId);
    throw e;
  }
}

const ID_PAGAMENTO = /^pay_[A-Za-z0-9]{4,50}$/;

/** Situação do pedido para a tela de pagamento. O id do pagamento (difícil de adivinhar) faz o papel de senha; devolve só o status. */
export async function consultarPedido(admin: SupabaseClient, paymentId: string): Promise<{ status: "pago" | "pendente" | "cancelado" | "desconhecido"; codigo: string | null }> {
  if (!ID_PAGAMENTO.test(paymentId)) return { status: "desconhecido", codigo: null };
  const { data, error } = await admin.from("loja_pedidos").select("id, status").eq("asaas_payment_id", paymentId).maybeSingle();
  if (error) throw error;
  const l = data as Linha | null;
  if (!l) return { status: "desconhecido", codigo: null };
  const status = l["status"] === "pago" || l["status"] === "entregue" ? "pago" : l["status"] === "cancelado" ? "cancelado" : "pendente";
  return { status, codigo: codigoDoPedido(String(l["id"])) };
}

/**
 * Evento do Asaas que diz respeito à loja. `true` = era da loja (tratado, o webhook não segue para mensalidades);
 * `false` = não é, o webhook segue o caminho de sempre.
 */
export async function tratarEventoLoja(admin: SupabaseClient, evento: string, pagamento: Linha | null | undefined): Promise<boolean> {
  if (!pagamento || !ehReferenciaLoja(pagamento["externalReference"])) return false;
  const pedidoId = String(pagamento["externalReference"]).slice(PREFIXO_REFERENCIA.length);

  switch (evento) {
    case "PAYMENT_RECEIVED":
    case "PAYMENT_CONFIRMED": {
      // Só sai de "aguardando": evento repetido não desfaz uma entrega.
      const { error } = await admin.from("loja_pedidos").update({ status: "pago", pago_em: new Date().toISOString() }).eq("id", pedidoId).eq("status", "aguardando_pagamento");
      if (error) throw error;
      break;
    }
    case "PAYMENT_DELETED":
    case "PAYMENT_REFUNDED": {
      const { error } = await admin.from("loja_pedidos").update({ status: "cancelado" }).eq("id", pedidoId).eq("status", "aguardando_pagamento");
      if (error) throw error;
      break;
    }
    // PAYMENT_OVERDUE: o PIX do pedido vence no dia; quem pagar depois ainda é reconhecido por RECEIVED.
  }
  return true;
}
