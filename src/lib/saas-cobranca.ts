// Regras puras da cobrança do SaaS pelo Asaas (fase 5b). Nada aqui fala com o banco nem com o Asaas.
import type { StatusDeAcademia } from "@/lib/academia";

/** Dias de atraso da assinatura até a conta virar somente leitura (suspensa). */
export const DIAS_DE_CARENCIA = 7;

const UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i;

/** Referência gravada na assinatura e nas cobranças do Asaas: liga o pagamento à academia. */
export const referenciaDaAssinatura = (academiaId: string): string => `saas:${academiaId}`;

export function academiaDaReferencia(ref: unknown): string | null {
  if (typeof ref !== "string" || !ref.startsWith("saas:")) return null;
  const m = UUID.exec(ref.slice(5));
  return m && m[0].length === ref.length - 5 ? m[0].toLowerCase() : null;
}

export const valorEmReais = (precoCentavos: number): number => Math.round(precoCentavos) / 100;

const EVENTOS_DE_PAGAMENTO_OK = new Set(["PAYMENT_CONFIRMED", "PAYMENT_RECEIVED"]);
const EVENTOS_DE_ATRASO = new Set(["PAYMENT_OVERDUE"]);
const EVENTOS_DE_ESTORNO = new Set(["PAYMENT_REFUNDED", "PAYMENT_CHARGEBACK_REQUESTED"]);
const EVENTOS_DE_CANCELAMENTO = new Set(["SUBSCRIPTION_DELETED", "SUBSCRIPTION_INACTIVATED"]);

export const eventoDePagamentoOk = (evento: string): boolean => EVENTOS_DE_PAGAMENTO_OK.has(evento);
export const eventoDeCancelamento = (evento: string): boolean => EVENTOS_DE_CANCELAMENTO.has(evento);

export const eventoDeEstorno = (evento: string): boolean => EVENTOS_DE_ESTORNO.has(evento);
export const eventoDeCobrancaDoSaas = (evento: string): boolean =>
  EVENTOS_DE_PAGAMENTO_OK.has(evento) || EVENTOS_DE_ATRASO.has(evento) || EVENTOS_DE_ESTORNO.has(evento) || EVENTOS_DE_CANCELAMENTO.has(evento);

/**
 * Próximo status da academia depois de um evento do Asaas (null = nada muda).
 * Quem chama já conferiu que o evento é da assinatura ATUAL (evento de assinatura antiga nem chega aqui).
 * - pago: vira ativa (inclusive suspensa que regularizou e cancelada que reassina e paga a 1ª fatura);
 * - atraso: ativa vira inadimplente (carência de DIAS_DE_CARENCIA antes de suspender);
 * - estorno/chargeback: o dinheiro voltou, então suspende na hora (sem carência nova);
 * - assinatura apagada/inativada: cancelada.
 */
export function proximoStatus(atual: StatusDeAcademia, evento: string): StatusDeAcademia | null {
  if (EVENTOS_DE_PAGAMENTO_OK.has(evento)) return atual === "ativa" ? null : "ativa";
  if (EVENTOS_DE_ATRASO.has(evento)) return atual === "ativa" ? "inadimplente" : null;
  if (EVENTOS_DE_ESTORNO.has(evento)) return atual === "suspensa" || atual === "cancelada" ? null : "suspensa";
  if (EVENTOS_DE_CANCELAMENTO.has(evento)) return atual === "cancelada" ? null : "cancelada";
  return null;
}

/** Inadimplente há `DIAS_DE_CARENCIA` dias ou mais deve ser suspensa. */
export function deveSuspender(inadimplenteDesde: string | null, agora: Date = new Date()): boolean {
  if (!inadimplenteDesde) return false;
  const ms = agora.getTime() - new Date(inadimplenteDesde).getTime();
  return ms >= DIAS_DE_CARENCIA * 86_400_000;
}

const dataBrt = (d: Date): string => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(d);

/** 1º vencimento: no fim do teste grátis; se já passou (ou não há teste), amanhã. Formato AAAA-MM-DD (BRT). */
export function primeiroVencimento(trialAte: string | null, agora: Date = new Date()): string {
  const amanha = new Date(agora.getTime() + 86_400_000);
  const fimDoTrial = trialAte ? new Date(trialAte) : null;
  return dataBrt(fimDoTrial && fimDoTrial.getTime() > amanha.getTime() ? fimDoTrial : amanha);
}
