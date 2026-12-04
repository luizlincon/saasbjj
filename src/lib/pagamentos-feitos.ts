import { hojeISO } from "@/lib/format";

/** Regras puras do histórico "Pagamentos feitos" do aluno. */

export interface PagamentoFeito {
  id: string;
  student_id: string;
  amount: number | string;
  paid_amount: number | string | null;
  paid_at: string | null;
  due_date: string;
  description: string | null;
  payment_method: string | null;
  invoice_url: string | null;
  status: string;
}

export const ROTULO_FORMA: Record<string, string> = {
  pix: "PIX",
  cartao_credito: "Cartão de crédito",
  // Baixas feitas pela administração (o banco aceita estes valores; os tipos gerados ainda não listam).
  dinheiro: "Dinheiro",
  debito: "Débito",
  transferencia: "Transferência",
};

export const rotuloForma = (m: string | null | undefined): string => (m && ROTULO_FORMA[m]) || "Pagamento";

/** Valor efetivamente pago (o recebido, quando existe; senão o da cobrança). */
export function valorPago(c: Pick<PagamentoFeito, "amount" | "paid_amount">): number {
  const bruto = c.paid_amount ?? c.amount;
  const n = typeof bruto === "string" ? Number(bruto) : bruto;
  return Number.isFinite(n) ? n : 0;
}

/** Dia do pagamento em Brasília (`YYYY-MM-DD`); sem data de pagamento (baixa antiga), cai no vencimento. */
export function diaDoPagamento(c: Pick<PagamentoFeito, "paid_at" | "due_date">): string {
  if (c.paid_at) {
    const d = new Date(c.paid_at);
    if (!Number.isNaN(d.getTime())) return hojeISO(d);
  }
  return c.due_date;
}

/** Só as cobranças pagas, da mais recente para a mais antiga. */
export function pagamentosFeitos<T extends PagamentoFeito>(cobrancas: T[]): T[] {
  return cobrancas
    .filter((c) => c.status === "pago")
    .sort((a, b) => {
      const da = diaDoPagamento(a);
      const db = diaDoPagamento(b);
      return da === db ? 0 : da < db ? 1 : -1;
    });
}
