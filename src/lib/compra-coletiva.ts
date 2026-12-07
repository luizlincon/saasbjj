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

export interface PedidoResumo {
  id: string;
  nome: string;
  tamanho: string | null;
  valor: number;
  status: "aguardando_pagamento" | "pago" | "cancelado" | "reembolsado";
  pagoEm: string | null;
}

export interface ResumoDaLista {
  pagos: number;
  aguardando: number;
  /** Soma dos pedidos pagos (o que de fato entrou). */
  arrecadado: number;
  /** Quantidade por tamanho, só dos pagos: é o que vai no pedido ao fornecedor. */
  porTamanho: Array<{ tamanho: string; quantidade: number }>;
  /** Pagos na ordem do pagamento (1º a pagar = posição 1). */
  fila: Array<PedidoResumo & { posicao: number }>;
}

const centavos = (v: number) => Math.round(v * 100) / 100;

export function resumirLista(pedidos: PedidoResumo[]): ResumoDaLista {
  const pagos = pedidos
    .filter((p) => p.status === "pago")
    .sort((a, b) => (a.pagoEm ?? "").localeCompare(b.pagoEm ?? "") || a.id.localeCompare(b.id));
  const contagem = new Map<string, number>();
  for (const p of pagos) {
    const t = p.tamanho ?? "Único";
    contagem.set(t, (contagem.get(t) ?? 0) + 1);
  }
  return {
    pagos: pagos.length,
    aguardando: pedidos.filter((p) => p.status === "aguardando_pagamento").length,
    arrecadado: centavos(pagos.reduce((s, p) => s + p.valor, 0)),
    porTamanho: [...contagem].map(([tamanho, quantidade]) => ({ tamanho, quantidade })).sort((a, b) => a.tamanho.localeCompare(b.tamanho, "pt-BR", { numeric: true })),
    fila: pagos.map((p, i) => ({ ...p, posicao: i + 1 })),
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
