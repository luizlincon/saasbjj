// +Progressive Shop: regras puras (sem banco, sem rede). Usadas pelo servidor e pelo carrinho do navegador.

export const MAX_POR_ITEM = 10;
export const MAX_ITENS_NO_PEDIDO = 20;
export const MAX_IMAGENS_POR_PRODUTO = 6;
export const CATEGORIAS_SUGERIDAS = ["Kimonos", "Camisetas", "No-Gi", "Acessórios", "Kids", "Outros"] as const;

/** Categoria de camisetas ("Camisetas", "Camiseta"...): é exibida na arara em vez da grade. */
export const ehCamiseta = (categoria: string): boolean => /camiset/i.test(categoria);

export function slugificar(texto: string): string {
  return texto
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60);
}

/** Uma cor de uma estampa: cada cor é um produto da loja, com endereço (slug) próprio. */
export interface CorDaEstampa {
  slug: string;
  cor: string;
  corHex: string | null;
  esgotado: boolean;
}

interface ComEstampa {
  slug: string;
  nome: string;
  estampa: string | null;
  cor: string | null;
  corHex: string | null;
  esgotado: boolean;
  /** Modelo da peça (camiseta, moletom...). Ausente/nulo = estampa sem modelos, como antes. */
  modelo?: string | null;
  preco?: number;
  precoOriginal?: number | null;
  /** Só ajuda a separar Feminino de Masculino (junto com o modelo). */
  categoria?: string | null;
}

/** Valor antigo riscado: só vale se for MAIOR que o preço atual (senão não é oferta). */
export const precoOriginalValido = (original: number | null | undefined, preco: number): number | null =>
  typeof original === "number" && Number.isFinite(original) && original > preco ? original : null;

/**
 * Preço que vale agora. Ofertas LIGADAS: paga `preco` e o `original` aparece riscado. Ofertas DESLIGADAS: o produto volta ao valor
 * original (paga o `original`, sem risco). Produto sem original válido nunca muda. É o único lugar que decide isso: vitrine,
 * página do produto e pedido passam por aqui, então o que o cliente vê é sempre o que é cobrado.
 */
export function aplicarOfertas(preco: number, original: number | null | undefined, ofertasLigadas: boolean): { preco: number; precoOriginal: number | null } {
  const valido = precoOriginalValido(original, preco);
  if (valido === null) return { preco, precoOriginal: null };
  return ofertasLigadas ? { preco, precoOriginal: valido } : { preco: valido, precoOriginal: null };
}

/** Percentual de desconto arredondado (ex.: 114,90 -> 68,90 = 40%). */
export const percentualDeDesconto = (original: number, preco: number): number => Math.round((1 - preco / original) * 100);

export type Genero = "feminino" | "masculino";

/**
 * Feminino ou Masculino de uma peça, pelo modelo/categoria/nome ("Feminino", "Lady", "Cropped", "Baby look" = feminino;
 * o resto, inclusive unissex e infantil, entra em masculino). Só vale para estampas que têm modelos (ver `chaveGenero`).
 */
export const generoDe = (p: { modelo?: string | null; categoria?: string | null; nome?: string | null }): Genero =>
  /feminin|lady|cropped|baby ?look/i.test(`${p.modelo ?? ""} ${p.categoria ?? ""} ${p.nome ?? ""}`) ? "feminino" : "masculino";

export const ROTULO_GENERO: Record<Genero, string> = { feminino: "Feminino", masculino: "Masculino" };

/** Estampa sem modelo nunca se divide por gênero (comportamento de antes). */
const chaveGenero = (p: ComEstampa): string => (chaveModelo(p.modelo) ? generoDe(p) : "");

/** Um modelo da estampa: leva ao produto dele (na mesma cor da atual, se existir), com o menor preço do modelo. */
export interface ModeloDaEstampa {
  slug: string;
  modelo: string;
  preco: number | null;
  /** Valor antigo do produto de menor preço do modelo (oferta), se houver. */
  precoOriginal: number | null;
  esgotado: boolean;
}

const chaveModelo = (modelo: string | null | undefined): string => modelo?.trim().toLocaleLowerCase("pt-BR") ?? "";

const chaveEstampa = (estampa: string | null): string | null => estampa?.trim().toLocaleLowerCase("pt-BR") || null;

/** Nome que o cliente vê para a estampa (sem a cor); produto sem estampa usa o próprio nome. */
export const nomeDaEstampa = (p: { nome: string; estampa: string | null }): string => p.estampa?.trim() || p.nome;

/** A cor como opção para o cliente; sem cor cadastrada, usa o nome do produto. */
export const corComoOpcao = (p: ComEstampa): CorDaEstampa => ({ slug: p.slug, cor: p.cor?.trim() || p.nome, corHex: p.corHex, esgotado: p.esgotado });

/**
 * Agrupa as cores da mesma estampa: a vitrine mostra um cartão por estampa (o primeiro na ordem da loja), com as cores
 * disponíveis. Produto sem estampa fica sozinho. A ordem dos grupos é a do primeiro produto de cada um.
 */
export function agruparPorEstampa<T extends ComEstampa>(produtos: T[]): Array<T & { cores: CorDaEstampa[]; precoMinimo: number | null; variosPrecos: boolean; rotuloGenero: string | null; emOferta: boolean }> {
  type Grupo = T & { cores: CorDaEstampa[]; precoMinimo: number | null; variosPrecos: boolean; rotuloGenero: string | null; emOferta: boolean };
  const grupos: Grupo[] = [];
  const porChave = new Map<string, Grupo>();
  const generosPorEstampa = new Map<string, Set<string>>();
  for (const p of produtos) {
    const e = chaveEstampa(p.estampa);
    const g = chaveGenero(p);
    if (e && g) generosPorEstampa.set(e, (generosPorEstampa.get(e) ?? new Set()).add(g));
  }
  for (const p of produtos) {
    const e = chaveEstampa(p.estampa);
    // Feminino e masculino da mesma estampa viram cartões separados.
    const chave = e ? `${e}|${chaveGenero(p)}` : null;
    const existente = chave ? porChave.get(chave) : undefined;
    if (existente) {
      // As bolinhas do cartão são as cores do modelo que o cartão mostra (o primeiro); os outros modelos entram só no preço.
      if (chaveModelo(p.modelo) === chaveModelo(existente.modelo)) existente.cores.push(corComoOpcao(p));
      if (typeof p.preco === "number") {
        if (existente.precoMinimo === null || p.preco < existente.precoMinimo) existente.precoMinimo = p.preco;
        if (p.preco !== existente.preco) existente.variosPrecos = true;
      }
      if (precoOriginalValido(p.precoOriginal, p.preco ?? 0) !== null) existente.emOferta = true;
      continue;
    }
    const grupo: Grupo = { ...p, cores: [corComoOpcao(p)], precoMinimo: typeof p.preco === "number" ? p.preco : null, variosPrecos: false, emOferta: precoOriginalValido(p.precoOriginal, p.preco ?? 0) !== null, rotuloGenero: e && (generosPorEstampa.get(e)?.size ?? 0) > 1 ? ROTULO_GENERO[generoDe(p)] : null };
    grupos.push(grupo);
    if (chave) porChave.set(chave, grupo);
  }
  return grupos;
}

/**
 * Página do produto: as cores do MESMO modelo do produto atual e os modelos da estampa (cada um leva à mesma cor, se existir).
 * `irmaos` = todos os produtos ativos da estampa, na ordem da loja (inclui o atual). Sem modelos cadastrados, `cores` são
 * todas as irmãs e `modelos` fica vazio: o comportamento de antes.
 */
export function opcoesDaEstampa(
  atual: ComEstampa,
  irmaos: ComEstampa[],
): { cores: CorDaEstampa[]; modelos: ModeloDaEstampa[]; generos: Array<{ genero: Genero; rotulo: string; slug: string; atual: boolean }> } {
  const todos = irmaos.length > 0 ? irmaos : [atual];
  if (!todos.some((p) => chaveModelo(p.modelo))) return { cores: todos.map(corComoOpcao), modelos: [], generos: [] };

  // Feminino e masculino são mostrados separados: modelos e cores são os do gênero do produto atual; a troca de gênero é à parte.
  const generoAtual = chaveGenero(atual);
  const lista = todos.filter((p) => chaveGenero(p) === generoAtual);
  const corAtualChave = atual.cor?.trim().toLocaleLowerCase("pt-BR") ?? "";
  const generos: Array<{ genero: Genero; rotulo: string; slug: string; atual: boolean }> = [];
  for (const g of ["masculino", "feminino"] as const) {
    const doGenero = todos.filter((p) => chaveModelo(p.modelo) && generoDe(p) === g);
    if (doGenero.length === 0) continue;
    const destino = (corAtualChave && doGenero.find((p) => (p.cor?.trim().toLocaleLowerCase("pt-BR") ?? "") === corAtualChave)) || doGenero[0]!;
    generos.push({ genero: g, rotulo: ROTULO_GENERO[g], slug: destino.slug, atual: g === generoAtual });
  }

  const doAtual = chaveModelo(atual.modelo);
  const cores = lista.filter((p) => chaveModelo(p.modelo) === doAtual).map(corComoOpcao);
  const corAtual = atual.cor?.trim().toLocaleLowerCase("pt-BR") ?? "";
  const porModelo = new Map<string, ComEstampa[]>();
  for (const p of lista) {
    const k = chaveModelo(p.modelo);
    porModelo.set(k, [...(porModelo.get(k) ?? []), p]);
  }
  const modelos: ModeloDaEstampa[] = [];
  for (const [k, grupo] of porModelo) {
    const destino = (corAtual && grupo.find((p) => (p.cor?.trim().toLocaleLowerCase("pt-BR") ?? "") === corAtual)) || grupo[0]!;
    const comPreco = grupo.filter((p) => typeof p.preco === "number");
    const precos = comPreco.map((p) => p.preco as number);
    const maisBarato = comPreco.find((p) => p.preco === Math.min(...precos));
    modelos.push({
      slug: destino.slug,
      modelo: k ? grupo[0]!.modelo!.trim() : "Outros",
      preco: precos.length ? Math.min(...precos) : null,
      precoOriginal: maisBarato ? precoOriginalValido(maisBarato.precoOriginal, maisBarato.preco as number) : null,
      esgotado: grupo.every((p) => p.esgotado),
    });
  }
  return { cores, modelos, generos: generos.length > 1 ? generos : [] };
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
  pago: "Pago",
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
  /** Só para a tela (pedir endereço); quem decide a entrega é o servidor, pelos SKUs do produto. */
  entregaEmCasa?: boolean;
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

/**
 * Acerta o preço guardado no navegador com o preço ATUAL da loja (oferta que começou/terminou). Só mexe em item cujo produto
 * ainda está à venda; devolve o MESMO array se nada mudou (evita regravar à toa). O servidor cobra pelo banco de qualquer jeito.
 */
export function reconciliarPrecos(carrinho: ItemCarrinho[], precosAtuais: ReadonlyMap<string, number>): ItemCarrinho[] {
  let mudou = false;
  const novo = carrinho.map((i) => {
    const atual = precosAtuais.get(i.produtoId);
    if (atual === undefined || !(atual > 0) || atual === i.preco) return i;
    mudou = true;
    return { ...i, preco: atual };
  });
  return mudou ? novo : carrinho;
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
        ...(i.entregaEmCasa === true ? { entregaEmCasa: true } : {}),
      });
    }
    return ok;
  } catch {
    return [];
  }
}

// ---------------------------------------------------------------- faturamento da loja (separado do financeiro da academia)

export interface PedidoParaFaturamento {
  status: string;
  total: number;
  pagoEm: string | null;
}

export interface Faturamento {
  total: number;
  pedidos: number;
  ticketMedio: number;
}

export interface ResumoFaturamento {
  hoje: Faturamento;
  mesAtual: Faturamento;
  mesAnterior: Faturamento;
  geral: Faturamento;
  /** PIX gerado e ainda não pago: não é dinheiro recebido. */
  aguardando: { pedidos: number; total: number };
  /** Pagos que ainda esperam retirada na academia. */
  paraEntregar: number;
  /** Últimos 6 meses (do mais antigo ao atual), `mes` = `YYYY-MM`. */
  porMes: Array<{ mes: string; total: number; pedidos: number }>;
}

const BRT_MS = 3 * 3_600_000;
/** Data civil em Brasília (`YYYY-MM-DD`) de um instante ISO (Brasília é UTC-3 fixo, sem horário de verão). */
const diaBrt = (iso: string): string => new Date(new Date(iso).getTime() - BRT_MS).toISOString().slice(0, 10);

function somar(lista: PedidoParaFaturamento[]): Faturamento {
  const total = centavos(lista.reduce((s, p) => s + p.total, 0));
  return { total, pedidos: lista.length, ticketMedio: lista.length ? centavos(total / lista.length) : 0 };
}

function mesAnteriorDe(mes: string): string {
  const [a, m] = mes.split("-").map(Number) as [number, number];
  return m === 1 ? `${a - 1}-12` : `${a}-${String(m - 1).padStart(2, "0")}`;
}

/** Só pedido PAGO ou ENTREGUE conta como entrada; o mês é o do pagamento (não o da criação do pedido). */
export function resumirFaturamento(pedidos: PedidoParaFaturamento[], hojeISO: string): ResumoFaturamento {
  const recebidos = pedidos.filter((p) => (p.status === "pago" || p.status === "entregue") && p.pagoEm);
  const dia = (p: PedidoParaFaturamento) => diaBrt(p.pagoEm as string);
  const mesAtual = hojeISO.slice(0, 7);
  const anterior = mesAnteriorDe(mesAtual);

  const meses: string[] = [mesAtual];
  while (meses.length < 6) meses.unshift(mesAnteriorDe(meses[0] as string));
  const aguardando = pedidos.filter((p) => p.status === "aguardando_pagamento");

  return {
    hoje: somar(recebidos.filter((p) => dia(p) === hojeISO)),
    mesAtual: somar(recebidos.filter((p) => dia(p).startsWith(mesAtual))),
    mesAnterior: somar(recebidos.filter((p) => dia(p).startsWith(anterior))),
    geral: somar(recebidos),
    aguardando: { pedidos: aguardando.length, total: centavos(aguardando.reduce((s, p) => s + p.total, 0)) },
    paraEntregar: pedidos.filter((p) => p.status === "pago").length,
    porMes: meses.map((mes) => {
      const f = somar(recebidos.filter((p) => dia(p).startsWith(mes)));
      return { mes, total: f.total, pedidos: f.pedidos };
    }),
  };
}
