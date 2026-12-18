import { diasEntre } from "@/lib/mensalidades";
import { valorComAtraso, type RegraAtraso } from "@/lib/atraso";

/**
 * Pagamento agrupado: o titular paga várias cobranças dele (a própria e as dos dependentes) com UM só PIX.
 * Funções puras: a seleção que pode ser juntada e a soma. O servidor repete estas conferências.
 */

export const MAX_COBRANCAS_NO_GRUPO = 10;

export interface CobrancaParaAgrupar {
  id: string;
  amount: number | string;
  due_date: string;
  status: string;
  product_id?: string | null;
  payment_method?: string | null;
  /** Débito automático ativo no banco: o banco debita sozinho, não há PIX para juntar. */
  pixAutomaticoAtivo?: boolean;
  /** CPF de quem PAGA a cobrança (responsável, ou o próprio aluno adulto). */
  pagadorCpf: string | null;
}

export type MotivoSelecao =
  | "poucas"
  | "muitas"
  | "repetida"
  | "nao_esta_em_aberto"
  | "nao_e_pix"
  | "debito_automatico"
  | "pagadores_diferentes"
  | "sem_pagador";

export const MENSAGEM_SELECAO: Record<MotivoSelecao, string> = {
  poucas: "Escolha pelo menos 2 cobranças para pagar juntas.",
  muitas: `Dá para juntar no máximo ${MAX_COBRANCAS_NO_GRUPO} cobranças por vez.`,
  repetida: "Há cobranças repetidas na seleção.",
  nao_esta_em_aberto: "Só cobranças em aberto podem ser pagas juntas.",
  nao_e_pix: "Só dá para juntar cobranças de PIX. Cartão de crédito tem débito próprio para cada aluno.",
  debito_automatico: "Cobrança com PIX Automático é debitada pelo banco sozinha: não entra no PIX único.",
  pagadores_diferentes: "Só dá para juntar cobranças pagas pela mesma pessoa (mesmo CPF).",
  sem_pagador: "Não encontramos o pagador de uma das cobranças. Fale com a recepção.",
};

const digitos = (v: string | null | undefined) => (v ?? "").replace(/\D/g, "");

export function validarSelecao(cobrancas: CobrancaParaAgrupar[]): { ok: true } | { ok: false; motivo: MotivoSelecao; mensagem: string } {
  const falha = (motivo: MotivoSelecao) => ({ ok: false as const, motivo, mensagem: MENSAGEM_SELECAO[motivo] });
  if (cobrancas.length < 2) return falha("poucas");
  if (cobrancas.length > MAX_COBRANCAS_NO_GRUPO) return falha("muitas");
  if (new Set(cobrancas.map((c) => c.id)).size !== cobrancas.length) return falha("repetida");
  if (cobrancas.some((c) => c.status !== "pendente" && c.status !== "vencido")) return falha("nao_esta_em_aberto");
  if (cobrancas.some((c) => c.pixAutomaticoAtivo)) return falha("debito_automatico");
  if (cobrancas.some((c) => (c.payment_method ?? "pix") !== "pix")) return falha("nao_e_pix");
  const cpfs = cobrancas.map((c) => digitos(c.pagadorCpf));
  if (cpfs.some((c) => c.length !== 11)) return falha("sem_pagador");
  if (new Set(cpfs).size !== 1) return falha("pagadores_diferentes");
  return { ok: true };
}

export interface ItemDoGrupo {
  id: string;
  /** Valor que entra no PIX único: o da cobrança, mais multa e juros se já venceu (a mesma conta do Asaas). */
  valor: number;
  original: number;
  acrescimo: number;
  diasAtraso: number;
}

/** Soma do PIX único, cobrança por cobrança, com a multa e os juros de quem está em atraso. */
export function calcularGrupo(cobrancas: CobrancaParaAgrupar[], hoje: string, regra: RegraAtraso): { itens: ItemDoGrupo[]; total: number } {
  const itens = cobrancas.map((c) => {
    const original = Math.round(Number(c.amount) * 100) / 100;
    const dias = Math.max(0, diasEntre(c.due_date, hoje));
    const v = valorComAtraso(original, dias, regra);
    return { id: c.id, valor: v.total, original, acrescimo: Math.round((v.total - original) * 100) / 100, diasAtraso: dias };
  });
  const total = Math.round(itens.reduce((s, i) => s + i.valor, 0) * 100) / 100;
  return { itens, total };
}

/** Texto que aparece no extrato do PIX: quem está sendo pago. */
export function descricaoDoGrupo(nomes: string[]): string {
  const unicos = [...new Set(nomes.map((n) => n.trim().split(/\s+/)[0] ?? "").filter(Boolean))];
  return `Mensalidades FlowFight Academy: ${unicos.join(" + ")}`.slice(0, 120);
}
