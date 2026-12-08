/**
 * Mudança do VALOR de uma mensalidade (só super admin). Regras puras: nada de banco, Asaas nem relógio.
 *
 * Duas opções: só esta mensalidade, ou esta e as seguintes (muda também o valor da matrícula, que é o que o gerador usa para as
 * mensalidades que ainda não existem, e o valor das já criadas e em aberto, ex.: as 12 do plano anual).
 * Nunca mexe em: cobrança paga/cancelada, taxa de matrícula, produto, mensalidade dentro de um PIX único aberto e a mensalidade
 * que o QR Code do Pix Automático paga. Mensalidade já passada (vencida) só muda se for a escolhida.
 */
import { MARCA_QR_PIX_AUTOMATICO } from "@/lib/pix-automatico";

export type EscopoValor = "so_esta" | "esta_e_futuras";

/** Abaixo disso é cortesia, que se faz de propósito (desconto), não por aqui. */
export const VALOR_MINIMO = 5;
export const VALOR_MAXIMO = 100000;

export class ValorMensalidadeError extends Error {}

export interface MensalidadeParaValor {
  id: string;
  due_date: string;
  status: string;
  amount: number;
  product_id?: string | null;
  description?: string | null;
  notes?: string | null;
  /** Está dentro de um PIX único aberto. */
  em_grupo?: boolean;
}

export interface AlvoValor {
  id: string;
  due_date: string;
  de: number;
  para: number;
}

export interface PlanoValor {
  /** A mensalidade escolhida vem primeiro (se for alterada); depois, as futuras. Pode ficar vazio (ex.: só o valor da matrícula muda). */
  alvos: AlvoValor[];
  /** Futuras que NÃO serão alteradas, com o motivo (ficam como estão). */
  puladas: { id: string; due_date: string; motivo: string }[];
  /** O valor da matrícula (próximas mensalidades) também muda. */
  atualizaMatricula: boolean;
}

const ABERTAS = ["pendente", "vencido"];
const centavos = (n: number) => Math.round(n * 100);

/** `null` se o valor serve; senão a mensagem. Duas casas no máximo: o Asaas e o PIX trabalham em centavos. */
export function problemaDoValor(valor: number): string | null {
  if (!Number.isFinite(valor)) return "Informe o valor da mensalidade.";
  if (Math.abs(valor * 100 - Math.round(valor * 100)) > 1e-6) return "Use no máximo duas casas decimais (centavos).";
  if (valor < VALOR_MINIMO) return `A mensalidade não pode ser menor que R$ ${VALOR_MINIMO},00. Para isentar, use o desconto de cortesia.`;
  if (valor > VALOR_MAXIMO) return "Valor acima do permitido.";
  return null;
}

/** Texto do porquê esta cobrança não pode mudar de valor, ou `null` se pode. */
export function motivoDeNaoMudar(c: MensalidadeParaValor, prefixoTaxa: string): string | null {
  if (!ABERTAS.includes(c.status)) return "só mensalidade em aberto pode mudar de valor";
  if (c.product_id) return "é cobrança de produto, não mensalidade";
  if ((c.description ?? "").startsWith(prefixoTaxa)) return "é a taxa de matrícula";
  if (c.em_grupo) return "está dentro de um PIX único aberto (cancele o PIX único antes)";
  if ((c.notes ?? "").startsWith(MARCA_QR_PIX_AUTOMATICO)) return "é paga pelo QR Code da autorização do Pix Automático";
  return null;
}

export function planejarMudancaDeValor(e: {
  /** A mensalidade de referência; `null` quando a matrícula não tem nenhuma em aberto (só o valor da matrícula muda). */
  cobranca: MensalidadeParaValor | null;
  irmas: MensalidadeParaValor[];
  novoValor: number;
  escopo: EscopoValor;
  prefixoTaxa: string;
}): PlanoValor {
  const p = problemaDoValor(e.novoValor);
  if (p) throw new ValorMensalidadeError(p);
  if (e.cobranca === null && e.escopo === "so_esta") throw new ValorMensalidadeError("Não há mensalidade em aberto para alterar só esta.");

  const alvos: AlvoValor[] = [];
  const puladas: PlanoValor["puladas"] = [];

  if (e.cobranca) {
    const motivo = motivoDeNaoMudar(e.cobranca, e.prefixoTaxa);
    if (motivo) throw new ValorMensalidadeError(`Esta mensalidade não pode mudar de valor: ${motivo}.`);
    if (centavos(e.cobranca.amount) !== centavos(e.novoValor)) {
      alvos.push({ id: e.cobranca.id, due_date: e.cobranca.due_date, de: e.cobranca.amount, para: e.novoValor });
    }
  }

  if (e.escopo === "esta_e_futuras") {
    const referencia = e.cobranca?.due_date ?? null;
    const futuras = e.irmas
      .filter((i) => i.id !== e.cobranca?.id && ABERTAS.includes(i.status) && !i.product_id && !(i.description ?? "").startsWith(e.prefixoTaxa))
      .filter((i) => referencia === null || i.due_date > referencia)
      .sort((a, b) => a.due_date.localeCompare(b.due_date));
    for (const f of futuras) {
      if (centavos(f.amount) === centavos(e.novoValor)) continue; // já está no valor novo
      const m = motivoDeNaoMudar(f, e.prefixoTaxa);
      if (m) puladas.push({ id: f.id, due_date: f.due_date, motivo: m });
      else alvos.push({ id: f.id, due_date: f.due_date, de: f.amount, para: e.novoValor });
    }
  }

  return { alvos, puladas, atualizaMatricula: e.escopo === "esta_e_futuras" };
}

/** Linha do histórico que fica nas observações da cobrança (vai ao FIM: marcas lidas por prefixo continuam valendo). */
export function registroDeValor(de: number, para: number, hoje: string, usuarioId?: string): string {
  const br = (iso: string) => iso.split("-").reverse().join("/");
  const n = (v: number) => v.toFixed(2).replace(".", ",");
  return `Valor alterado de R$ ${n(de)} para R$ ${n(para)} em ${br(hoje)}${usuarioId ? ` (admin ${usuarioId.slice(0, 8)})` : ""}`;
}
