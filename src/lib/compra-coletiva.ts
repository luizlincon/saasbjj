// Compra coletiva (lista de rashguard): regras puras, sem banco e sem relógio. Datas `AAAA-MM-DD` (o servidor passa "hoje" em BRT).

export const PREFIXO_REFERENCIA_LISTA = "lista:";

export const ehReferenciaLista = (ref: unknown): ref is string => typeof ref === "string" && ref.startsWith(PREFIXO_REFERENCIA_LISTA) && ref.length > PREFIXO_REFERENCIA_LISTA.length;

export const idDoPedidoDaReferencia = (ref: string): string => ref.slice(PREFIXO_REFERENCIA_LISTA.length);

export type StatusDaLista = "aberta" | "fechada" | "cancelada";

export interface EntradaSituacao {
  ativa: boolean;
  status: StatusDaLista;
  dataLimite: string;
  hoje: string;
  /** Pedidos com pagamento confirmado. */
  pagos: number;
  minimo: number;
}

export interface Situacao {
  /** O aluno pode entrar e pagar agora? */
  aceitaPedidos: boolean;
  /** Por que não aceita (texto curto para a tela); `null` quando aceita. */
  motivo: string | null;
  /** Quantos pagos ainda faltam para o mínimo (0 = já bateu). */
  faltam: number;
  atingiuMinimo: boolean;
  /** A data limite já passou (a administração pode prorrogar). */
  prazoVencido: boolean;
}

/** Situação da lista. O prazo vale até o fim do dia da data limite (no dia dela ainda se paga). */
export function situacaoDaLista(e: EntradaSituacao): Situacao {
  const faltam = Math.max(0, e.minimo - e.pagos);
  const prazoVencido = e.hoje > e.dataLimite;
  const base = { faltam, atingiuMinimo: faltam === 0, prazoVencido };
  if (e.status === "fechada") return { ...base, aceitaPedidos: false, motivo: "Lista fechada: o pedido já foi feito." };
  if (e.status === "cancelada") return { ...base, aceitaPedidos: false, motivo: "Lista cancelada." };
  if (!e.ativa) return { ...base, aceitaPedidos: false, motivo: "Lista desativada no momento." };
  if (prazoVencido) return { ...base, aceitaPedidos: false, motivo: "O prazo desta lista terminou." };
  return { ...base, aceitaPedidos: true, motivo: null };
}

/** Modelo da peça com preço próprio (ex.: manga longa e manga curta). */
export interface ModeloDaLista {
  nome: string;
  preco: number;
}

const arredondar = (v: number) => Math.round(v * 100) / 100;

/** Modelos: sem nome vazio ou repetido (sem diferenciar maiúsculas), preço de pelo menos R$ 5, até 6 itens. */
export function normalizarModelos(bruto: ModeloDaLista[]): ModeloDaLista[] {
  const vistos = new Set<string>();
  const saida: ModeloDaLista[] = [];
  for (const m of bruto) {
    const nome = m.nome.trim().replace(/\s+/g, " ");
    const preco = arredondar(Number(m.preco));
    if (!nome || nome.length > 40 || !Number.isFinite(preco) || preco < 5 || vistos.has(nome.toLowerCase())) continue;
    vistos.add(nome.toLowerCase());
    saida.push({ nome, preco });
  }
  return saida.slice(0, 6);
}

/** Texto do formulário do admin, uma linha por modelo: "Manga Longa = 129,90". Linha inválida é ignorada. */
export function lerModelos(texto: string): ModeloDaLista[] {
  const itens: ModeloDaLista[] = [];
  for (const linha of texto.split(/\n/)) {
    const corte = Math.max(linha.lastIndexOf("="), linha.lastIndexOf(";"));
    if (corte < 1) continue;
    const bruto = linha.slice(corte + 1).replace(/[^\d.,]/g, "");
    const preco = Number(bruto.includes(",") ? bruto.replace(/\./g, "").replace(",", ".") : bruto);
    itens.push({ nome: linha.slice(0, corte), preco });
  }
  return normalizarModelos(itens);
}

export const textoDosModelos = (modelos: ModeloDaLista[]): string => modelos.map((m) => `${m.nome} = ${m.preco.toFixed(2).replace(".", ",")}`).join("\n");

/** Preço e modelo do pedido. Lista com modelos exige escolher um deles; lista sem modelos cobra o preço único. */
export function precoDoPedido(precoUnico: number, modelos: ModeloDaLista[], escolhido: string | null | undefined): { ok: true; valor: number; modelo: string | null } | { ok: false; motivo: string } {
  if (modelos.length === 0) return { ok: true, valor: arredondar(precoUnico), modelo: null };
  const m = modelos.find((x) => x.nome.toLowerCase() === (escolhido ?? "").trim().toLowerCase());
  if (!m) return { ok: false, motivo: "Escolha um modelo da lista." };
  return { ok: true, valor: arredondar(m.preco), modelo: m.nome };
}

/** Tamanhos: sem repetição, sem vazios, em maiúsculas, até 12 itens de 1 a 12 caracteres. */
export function normalizarTamanhos(bruto: string[]): string[] {
  const vistos = new Set<string>();
  const saida: string[] = [];
  for (const t of bruto) {
    const v = t.trim().toUpperCase();
    if (!v || v.length > 12 || vistos.has(v)) continue;
    vistos.add(v);
    saida.push(v);
  }
  return saida.slice(0, 12);
}

/** Uma peça do pedido: modelo (se a lista tem) e tamanho. */
export interface ItemDoPedido {
  modelo: string | null;
  tamanho: string | null;
}

export interface PedidoResumo {
  id: string;
  nome: string;
  tamanho: string | null;
  /** Modelo escolhido (ex.: Manga Longa); `null` em lista sem modelos. */
  modelo?: string | null;
  /** Peças do pedido (carrinho). Sem isto, o pedido vale uma peça só: `modelo` + `tamanho`. */
  itens?: ItemDoPedido[] | undefined;
  valor: number;
  status: "aguardando_pagamento" | "pago" | "cancelado" | "reembolsado";
  pagoEm: string | null;
}

export interface ResumoDaLista {
  /** Peças dos pedidos pagos (é o que conta para o mínimo). */
  pagos: number;
  /** Pedidos (PIX) pagos. */
  pedidosPagos: number;
  aguardando: number;
  /** Soma dos pedidos pagos (o que de fato entrou). */
  arrecadado: number;
  /** Quantidade por tamanho, só dos pagos: é o que vai no pedido ao fornecedor. */
  porTamanho: Array<{ tamanho: string; quantidade: number }>;
  /** Pagos na ordem do pagamento (1º a pagar = posição 1). */
  fila: Array<PedidoResumo & { posicao: number; rotulo: string; pecas: number }>;
}

const centavos = (v: number) => Math.round(v * 100) / 100;

/** "Manga Longa · M", "M", "Manga Curta" ou "Único". */
export const rotuloDoPedido = (p: Pick<PedidoResumo, "modelo" | "tamanho">): string => [p.modelo, p.tamanho].filter(Boolean).join(" · ") || "Único";

/** Peças do pedido; pedido antigo (sem itens) é uma peça só. */
export const itensDoPedido = (p: Pick<PedidoResumo, "modelo" | "tamanho" | "itens">): ItemDoPedido[] => (p.itens && p.itens.length > 0 ? p.itens : [{ modelo: p.modelo ?? null, tamanho: p.tamanho }]);

/** "Manga Longa · G, 2× Manga Curta · M": iguais agrupadas, na ordem em que aparecem. */
export function rotuloDosItens(itens: ItemDoPedido[]): string {
  const contagem = new Map<string, number>();
  for (const i of itens) {
    const r = rotuloDoPedido(i);
    contagem.set(r, (contagem.get(r) ?? 0) + 1);
  }
  return [...contagem].map(([r, n]) => (n > 1 ? `${n}× ${r}` : r)).join(", ");
}

export function resumirLista(pedidos: PedidoResumo[]): ResumoDaLista {
  const pagos = pedidos
    .filter((p) => p.status === "pago")
    .sort((a, b) => (a.pagoEm ?? "").localeCompare(b.pagoEm ?? "") || a.id.localeCompare(b.id));
  const contagem = new Map<string, number>();
  let pecas = 0;
  for (const p of pagos) {
    for (const i of itensDoPedido(p)) {
      const t = rotuloDoPedido(i);
      contagem.set(t, (contagem.get(t) ?? 0) + 1);
      pecas++;
    }
  }
  return {
    pagos: pecas,
    pedidosPagos: pagos.length,
    aguardando: pedidos.filter((p) => p.status === "aguardando_pagamento").length,
    arrecadado: centavos(pagos.reduce((s, p) => s + p.valor, 0)),
    porTamanho: [...contagem].map(([tamanho, quantidade]) => ({ tamanho, quantidade })).sort((a, b) => a.tamanho.localeCompare(b.tamanho, "pt-BR", { numeric: true })),
    fila: pagos.map((p, i) => ({ ...p, posicao: i + 1, rotulo: rotuloDosItens(itensDoPedido(p)), pecas: itensDoPedido(p).length })),
  };
}

/** Texto pronto para copiar e mandar ao fornecedor. */
export function textoDoPedido(titulo: string, resumo: ResumoDaLista): string {
  const linhas = resumo.porTamanho.map((t) => `- ${t.tamanho}: ${t.quantidade}`);
  return [`Pedido: ${titulo}`, `Total: ${resumo.pagos} peças`, ...linhas].join("\n");
}

/** O super admin só pode fechar a lista com o mínimo de pagos. */
export function podeFechar(situacao: Pick<Situacao, "atingiuMinimo">, status: StatusDaLista): { ok: true } | { ok: false; motivo: string } {
  if (status !== "aberta") return { ok: false, motivo: "A lista já foi fechada ou cancelada." };
  if (!situacao.atingiuMinimo) return { ok: false, motivo: "Ainda não bateu o mínimo de pagos." };
  return { ok: true };
}
