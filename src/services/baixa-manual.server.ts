import type { SupabaseClient } from "@supabase/supabase-js";

/**
 * Baixa manual de uma cobrança (cliente pagou fora do Asaas: PIX direto, dinheiro, débito, transferência, ou o cartão
 * recorrente foi recusado e ele pagou de outro jeito). Vale para QUALQUER cobrança em aberto, com ou sem vínculo no
 * Asaas. Quando há vínculo, o Asaas também é baixado, para ele parar de tentar cobrar o cartão e de avisar o cliente.
 *
 * A forma de pagamento gravada é a do que de fato aconteceu naquele mês, sem mexer na forma da matrícula.
 */

export const FORMAS_BAIXA = ["pix", "dinheiro", "debito", "transferencia", "cartao_credito"] as const;
export type FormaBaixa = (typeof FORMAS_BAIXA)[number];

export interface AsaasBaixa {
  receiveInCash(
    paymentId: string,
    d: { paymentDate: string; value: number; notifyCustomer: boolean },
  ): Promise<unknown>;
}

export interface EntradaBaixa {
  chargeId: string;
  forma: FormaBaixa;
  /** Dia em que o dinheiro entrou (`YYYY-MM-DD`). */
  pagoEm: string;
  usuarioId: string;
}

export interface DepsBaixa {
  supabase: SupabaseClient;
  asaas: AsaasBaixa;
  /** Marca como paga e reavalia aluno/matrícula (`activateEnrollmentAfterPayment`). */
  ativar: (chargeId: string) => Promise<unknown>;
  agora?: Date;
}

export async function baixarCobrancaManual(e: EntradaBaixa, deps: DepsBaixa): Promise<{ jaPaga: false }> {
  const { supabase } = deps;
  const { data: c, error } = await supabase
    .from("charges")
    .select("id, amount, status, asaas_payment_id")
    .eq("id", e.chargeId)
    .maybeSingle();
  if (error || !c) throw new Error("Cobrança não encontrada.");
  if (c.status === "pago") throw new Error("Esta cobrança já foi recebida.");
  if (c.status === "cancelado") throw new Error("Não é possível receber uma cobrança cancelada.");
  if (c.status === "estornado") throw new Error("Não é possível receber uma cobrança estornada.");

  if (c.asaas_payment_id) {
    try {
      await deps.asaas.receiveInCash(c.asaas_payment_id, {
        paymentDate: e.pagoEm,
        value: Number(c.amount),
        notifyCustomer: false,
      });
    } catch (err) {
      throw new Error(`Falha ao encerrar a cobrança: ${err instanceof Error ? err.message : "erro"}`);
    }
  }

  // Grava forma, data e auditoria ANTES de ativar: a ativação lê a cobrança e não mexe nesses campos.
  const { error: eUp } = await supabase
    .from("charges")
    .update({
      payment_method: e.forma,
      payment_log: {
        manual_receipt_by: e.usuarioId,
        received_at: (deps.agora ?? new Date()).toISOString(),
        paid_on: e.pagoEm,
        informed_method: e.forma,
        asaas_payment_id: c.asaas_payment_id,
      },
    })
    .eq("id", c.id);
  if (eUp) throw eUp;

  await deps.ativar(c.id);

  // A ativação carimba o instante atual; o que vale para o caixa é o dia informado.
  await supabase.from("charges").update({ paid_at: `${e.pagoEm}T12:00:00-03:00` }).eq("id", c.id);
  return { jaPaga: false };
}
