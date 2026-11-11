import { PREFIXO_TAXA_MATRICULA } from "@/lib/billing";

export type CobrancaBruta = { id: string; amount: number | string; due_date: string; status: string; description?: string | null };

export type SituacaoParcela = "paga" | "vencida" | "em_aberto";

export type Parcela = { id: string; numero: number; valor: number; vencimento: string; situacao: SituacaoParcela };

export type ResumoParcelas = {
  parcelas: Parcela[];
  total: number;
  pagas: number;
  vencidas: number;
  emAberto: number;
  /** Próxima parcela não paga (a vencida mais antiga, senão a próxima a vencer). */
  proxima: Parcela | null;
  /** Mais de uma parcela: mostra "1/12" como fatura de cartão. */
  parcelado: boolean;
};

/**
 * Parcelas do plano (mensalidades) do aluno, numeradas por vencimento ("1/12"). A taxa de matrícula e as canceladas
 * não entram. Vencida = status `vencido` ou data já passada e não paga; em aberto = ainda dentro do prazo (não é pendência).
 */
export function resumirParcelas(cobrancas: CobrancaBruta[], hoje: string): ResumoParcelas {
  const mensalidades = cobrancas
    .filter((c) => c.status !== "cancelado" && !(c.description ?? "").startsWith(PREFIXO_TAXA_MATRICULA))
    .sort((a, b) => a.due_date.localeCompare(b.due_date));

  const parcelas: Parcela[] = mensalidades.map((c, i) => ({
    id: c.id,
    numero: i + 1,
    valor: Number(c.amount),
    vencimento: c.due_date,
    situacao: c.status === "pago" ? "paga" : c.status === "vencido" || c.due_date < hoje ? "vencida" : "em_aberto",
  }));

  const naoPagas = parcelas.filter((p) => p.situacao !== "paga");
  return {
    parcelas,
    total: parcelas.length,
    pagas: parcelas.length - naoPagas.length,
    vencidas: parcelas.filter((p) => p.situacao === "vencida").length,
    emAberto: parcelas.filter((p) => p.situacao === "em_aberto").length,
    proxima: naoPagas[0] ?? null,
    parcelado: parcelas.length > 1,
  };
}

export type TomStatus = "success" | "danger" | "warning" | "muted";

/**
 * Rótulo e cor de uma cobrança em qualquer tela: em aberto (dentro do prazo) é neutro; vermelho só para vencida
 * (status `vencido` ou data passada sem pagar); paga em verde.
 */
export function situacaoDaCobranca(status: string, vencimento: string, hoje: string): { label: string; tone: TomStatus } {
  if (status === "pago") return { label: "Pago", tone: "success" };
  if (status === "vencido" || (status === "pendente" && vencimento < hoje)) return { label: "Vencido", tone: "danger" };
  if (status === "pendente") return { label: "Em aberto", tone: "muted" };
  if (status === "cancelado") return { label: "Cancelado", tone: "muted" };
  if (status === "estornado") return { label: "Estornado", tone: "muted" };
  return { label: status, tone: "muted" };
}
