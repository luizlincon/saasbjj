// +Progressive Shop: regras puras (sem banco, sem rede). Usadas pelo servidor e pelo carrinho do navegador.

export const MAX_POR_ITEM = 10;
export const MAX_ITENS_NO_PEDIDO = 20;
export const MAX_IMAGENS_POR_PRODUTO = 6;
export const CATEGORIAS_SUGERIDAS = ["Kimonos", "Camisetas", "No-Gi", "Acessórios", "Kids", "Outros"] as const;

export function slugificar(texto: string): string {
  return texto
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60);
}

/** Arredonda para centavos sem erro de ponto flutuante. */
export const centavos = (v: number): number => Math.round((v + Number.EPSILON) * 100) / 100;

export interface ProdutoLoja {
  id: string;
  nome: string;
  preco: number;
  ativo: boolean;
  esgotado: boolean;
  tamanhos: string[];
  tamanhos_esgotados: string[];
}

export interface ItemPedido {
  produtoId: string;
  tamanho: string | null;
  quantidade: number;
}

export interface ItemValidado {
  produto: ProdutoLoja;
  tamanho: string | null;
  quantidade: number;
  subtotal: number;
}

export class PedidoInvalido extends Error {}

/** Confere cada item do carrinho contra o catálogo REAL (o navegador só diz o que quer; preço e estoque são do servidor). */
export function validarItens(itens: ItemPedido[], catalogo: Map<string, ProdutoLoja>): { itens: ItemValidado[]; total: number } {
  if (itens.length === 0) throw new PedidoInvalido("O carrinho está vazio.");
  if (itens.length > MAX_ITENS_NO_PEDIDO) throw new PedidoInvalido("Itens demais no pedido.");

  const vistos = new Set<string>();
  const validados: ItemValidado[] = [];
  for (const i of itens) {
    const p = catalogo.get(i.produtoId);
    if (!p || !p.ativo) throw new PedidoInvalido("Um produto do carrinho não está mais à venda. Atualize o carrinho.");
    if (p.esgotado) throw new PedidoInvalido(`${p.nome} está esgotado.`);
    if (!Number.isInteger(i.quantidade) || i.quantidade < 1 || i.quantidade > MAX_POR_ITEM)
      throw new PedidoInvalido(`Quantidade inválida para ${p.nome} (de 1 a ${MAX_POR_ITEM}).`);

    let tamanho: string | null = null;
    if (p.tamanhos.length > 0) {
      if (!i.tamanho || !p.tamanhos.includes(i.tamanho)) throw new PedidoInvalido(`Escolha o tamanho de ${p.nome}.`);
      if (p.tamanhos_esgotados.includes(i.tamanho)) throw new PedidoInvalido(`${p.nome} no tamanho ${i.tamanho} está esgotado.`);
      tamanho = i.tamanho;
    }
    const chave = `${p.id}|${tamanho ?? ""}`;
    if (vistos.has(chave)) throw new PedidoInvalido("Item repetido no carrinho.");
    vistos.add(chave);

    validados.push({ produto: p, tamanho, quantidade: i.quantidade, subtotal: centavos(p.preco * i.quantidade) });
  }
  const total = centavos(validados.reduce((s, v) => s + v.subtotal, 0));
  return { itens: validados, total };
}

/** Código curto do pedido para falar com a recepção (8 primeiros caracteres do id, maiúsculos). */
export const codigoDoPedido = (id: string): string => id.replace(/-/g, "").slice(0, 8).toUpperCase();

export const STATUS_PEDIDO: Record<string, string> = {
  aguardando_pagamento: "Aguardando pagamento",
  pago: "Pago · retirar na academia",
  entregue: "Entregue",
  cancelado: "Cancelado",
};

/** Item do carrinho guardado no navegador. Só guarda o que ajuda a mostrar; o preço final vem do servidor. */
export interface ItemCarrinho {
  produtoId: string;
  slug: string;
  nome: string;
  preco: number;
  tamanho: string | null;
  quantidade: number;
  imagemId: string | null;
}

export const chaveDoItem = (i: Pick<ItemCarrinho, "produtoId" | "tamanho">) => `${i.produtoId}|${i.tamanho ?? ""}`;

export function adicionarAoCarrinho(carrinho: ItemCarrinho[], novo: ItemCarrinho): ItemCarrinho[] {
  const k = chaveDoItem(novo);
  const existe = carrinho.find((i) => chaveDoItem(i) === k);
  if (!existe) return [...carrinho, { ...novo, quantidade: Math.min(novo.quantidade, MAX_POR_ITEM) }];
  return carrinho.map((i) => (chaveDoItem(i) === k ? { ...i, preco: novo.preco, quantidade: Math.min(i.quantidade + novo.quantidade, MAX_POR_ITEM) } : i));
}

export function alterarQuantidade(carrinho: ItemCarrinho[], chave: string, quantidade: number): ItemCarrinho[] {
  if (quantidade < 1) return carrinho.filter((i) => chaveDoItem(i) !== chave);
  return carrinho.map((i) => (chaveDoItem(i) === chave ? { ...i, quantidade: Math.min(quantidade, MAX_POR_ITEM) } : i));
}

export const totalDoCarrinho = (c: ItemCarrinho[]): number => centavos(c.reduce((s, i) => s + i.preco * i.quantidade, 0));
export const quantidadeNoCarrinho = (c: ItemCarrinho[]): number => c.reduce((s, i) => s + i.quantidade, 0);

/** Lê o carrinho guardado, descartando qualquer coisa fora do formato (dado do navegador nunca é confiável). */
export function lerCarrinho(bruto: string | null): ItemCarrinho[] {
  if (!bruto) return [];
  try {
    const dados = JSON.parse(bruto) as unknown;
    if (!Array.isArray(dados)) return [];
    const ok: ItemCarrinho[] = [];
    for (const d of dados.slice(0, MAX_ITENS_NO_PEDIDO)) {
      const i = d as Partial<ItemCarrinho>;
      if (typeof i.produtoId !== "string" || typeof i.slug !== "string" || typeof i.nome !== "string") continue;
      if (typeof i.preco !== "number" || !(i.preco > 0)) continue;
      if (!Number.isInteger(i.quantidade) || (i.quantidade as number) < 1) continue;
      ok.push({
        produtoId: i.produtoId,
        slug: i.slug,
        nome: i.nome.slice(0, 120),
        preco: i.preco,
        tamanho: typeof i.tamanho === "string" ? i.tamanho : null,
        quantidade: Math.min(i.quantidade as number, MAX_POR_ITEM),
        imagemId: typeof i.imagemId === "string" ? i.imagemId : null,
      });
    }
    return ok;
  } catch {
    return [];
  }
}
