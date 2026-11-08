import { calcularPlano, gerarVencimentos } from "./regras";

/**
 * Financeiro do Clube do Kimono. Regras puras (sem banco nem relógio). É SEPARADO das mensalidades: parcelas do consórcio
 * vivem em `consortium_installments`, nunca em `charges`, e não mexem em presença, régua de cobrança nem inadimplência do aluno.
 */

export interface ParcelaNova {
  number: number;
  due_date: string;
  amount: number;
}

const maior = (a: string, b: string) => (a > b ? a : b);

/**
 * As parcelas de uma cota. A 1ª vence no dia de vencimento do grupo, no mês da data de início do grupo ou, para quem
 * entra depois, no mês da adesão (nunca antes da adesão). A soma é SEMPRE o total (centavos na última parcela).
 */
export function montarParcelas(g: {
  productAmount: number;
  feePct: number;
  parcelas: number;
  startDate: string;
  dueDay: number;
  joinedAt: string;
}): ParcelaNova[] {
  const plano = calcularPlano(g.productAmount, g.feePct, g.parcelas);
  const vencimentos = gerarVencimentos(maior(g.startDate, g.joinedAt), g.dueDay, g.parcelas);
  return plano.valores.map((amount, i) => ({ number: i + 1, due_date: vencimentos[i]!, amount }));
}

export type SituacaoFinanceira = "sem_parcelas" | "em_dia" | "atrasado" | "quitado";

export const ROTULO_SITUACAO_FINANCEIRA: Record<SituacaoFinanceira, string> = {
  sem_parcelas: "Sem parcelas",
  em_dia: "Em dia",
  atrasado: "Em atraso",
  quitado: "Quitado",
};

export interface ParcelaLinha {
  number: number;
  due_date: string;
  amount: number | string;
  status: "pendente" | "pago" | "vencido" | "cancelado";
  paid_amount?: number | string | null;
}

export interface SituacaoDaCota {
  situacao: SituacaoFinanceira;
  pagas: number;
  emAberto: number;
  vencidas: number;
  valorPago: number;
  valorEmAberto: number;
  valorVencido: number;
  proximoVencimento: string | null;
  diasDeAtraso: number;
}

const c = (v: number | string | null | undefined) => Math.round(Number(v ?? 0) * 100);

export function diasEntreDatas(de: string, ate: string): number {
  return Math.round((Date.parse(`${ate}T00:00:00Z`) - Date.parse(`${de}T00:00:00Z`)) / 86_400_000);
}

/** Parcela em aberto (pendente ou vencida) cujo vencimento já passou conta como atraso. */
export const estaAtrasada = (p: Pick<ParcelaLinha, "status" | "due_date">, hoje: string) =>
  (p.status === "pendente" || p.status === "vencido") && p.due_date < hoje;

export function situacaoDaCota(parcelas: ParcelaLinha[], hoje: string): SituacaoDaCota {
  const validas = parcelas.filter((p) => p.status !== "cancelado");
  const pagas = validas.filter((p) => p.status === "pago");
  const abertas = validas.filter((p) => p.status !== "pago");
  const vencidas = abertas.filter((p) => estaAtrasada(p, hoje));
  const maisAntiga = vencidas.map((p) => p.due_date).sort()[0];
  const proxima = abertas.filter((p) => !estaAtrasada(p, hoje)).map((p) => p.due_date).sort()[0] ?? null;
  const soma = (l: ParcelaLinha[], campo: "amount" | "paid_amount") => l.reduce((t, p) => t + c(p[campo] ?? p.amount), 0) / 100;
  let situacao: SituacaoFinanceira = "em_dia";
  if (validas.length === 0) situacao = "sem_parcelas";
  else if (abertas.length === 0) situacao = "quitado";
  else if (vencidas.length > 0) situacao = "atrasado";
  return {
    situacao,
    pagas: pagas.length,
    emAberto: abertas.length,
    vencidas: vencidas.length,
    valorPago: soma(pagas, "paid_amount"),
    valorEmAberto: soma(abertas, "amount"),
    valorVencido: soma(vencidas, "amount"),
    proximoVencimento: proxima,
    diasDeAtraso: maisAntiga ? Math.max(0, diasEntreDatas(maisAntiga, hoje)) : 0,
  };
}

export interface ResumoDoGrupo {
  cotas: number;
  quitadas: number;
  emDia: number;
  atrasadas: number;
  arrecadado: number;
  aReceber: number;
  emAtraso: number;
  /** Total que o grupo deve render quando todas as parcelas válidas forem pagas. */
  previsto: number;
}

/** Soma do grupo a partir da situação de cada cota ativa (cada item é o resultado de `situacaoDaCota`). */
export function resumoDoGrupo(cotas: SituacaoDaCota[]): ResumoDoGrupo {
  const soma = (f: (s: SituacaoDaCota) => number) => cotas.reduce((t, s) => t + Math.round(f(s) * 100), 0) / 100;
  return {
    cotas: cotas.length,
    quitadas: cotas.filter((s) => s.situacao === "quitado").length,
    emDia: cotas.filter((s) => s.situacao === "em_dia").length,
    atrasadas: cotas.filter((s) => s.situacao === "atrasado").length,
    arrecadado: soma((s) => s.valorPago),
    aReceber: soma((s) => s.valorEmAberto),
    emAtraso: soma((s) => s.valorVencido),
    previsto: soma((s) => s.valorPago + s.valorEmAberto),
  };
}

/** Prefixo que identifica, no Asaas, uma cobrança do consórcio (o webhook usa para não confundir com mensalidade). */
export const PREFIXO_REFERENCIA = "consorcio:";
export const referenciaAsaas = (installmentId: string) => `${PREFIXO_REFERENCIA}${installmentId}`;
export const ehReferenciaConsorcio = (ref: unknown) => typeof ref === "string" && ref.startsWith(PREFIXO_REFERENCIA);

/** A cobrança no Asaas é criada quando faltam até `antecedencia` dias (e nunca depois do vencimento). */
export function deveCobrarAgora(vencimento: string, hoje: string, antecedencia = 10): boolean {
  const dias = diasEntreDatas(hoje, vencimento);
  return dias >= 0 && dias <= antecedencia;
}

/** Forma gravada no lançamento a partir do tipo de cobrança do Asaas. */
export function formaDoAsaas(billingType: string | null | undefined): "pix" | "boleto" | "cartao" {
  if (billingType === "BOLETO") return "boleto";
  if (billingType === "CREDIT_CARD") return "cartao";
  return "pix";
}

/**
 * Regra do dono: quem está em atraso não pode ser contemplado (o banco recusa também). Devolve `null` se pode, ou o motivo.
 */
export function motivoDeNaoContemplar(s: Pick<SituacaoDaCota, "situacao" | "vencidas">): string | null {
  if (s.situacao === "atrasado") return `em atraso (${s.vencidas} parcela(s) vencida(s))`;
  if (s.situacao === "sem_parcelas") return "sem parcelas geradas";
  return null;
}
