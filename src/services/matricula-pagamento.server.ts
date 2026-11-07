import type { SupabaseClient } from "@supabase/supabase-js";

/**
 * Situação do pagamento da matrícula para a tela pública `/matricula`.
 *
 * O aluno que acabou de se cadastrar não tem login, e a RLS de `charges` só deixa ler administração e o dono
 * autenticado: a tela não pode consultar o banco direto (nunca veria "pago"). Esta consulta roda no servidor
 * e devolve SÓ o status. O id do pagamento do Asaas (`pay_...`, difícil de adivinhar) faz o papel de senha da consulta.
 */

export type StatusPagamentoMatricula =
  "pago" | "pendente" | "vencido" | "cancelado" | "desconhecido";

const ID_PAGAMENTO_ASAAS = /^pay_[A-Za-z0-9]{4,50}$/;

const STATUS: Record<string, StatusPagamentoMatricula> = {
  pago: "pago",
  pendente: "pendente",
  vencido: "vencido",
  cancelado: "cancelado",
  estornado: "cancelado",
};

export async function consultarPagamentoMatricula(deps: {
  supabase: SupabaseClient;
  paymentId: string;
}): Promise<{ status: StatusPagamentoMatricula }> {
  if (!ID_PAGAMENTO_ASAAS.test(deps.paymentId)) return { status: "desconhecido" };

  const { data, error } = await deps.supabase
    .from("charges")
    .select("status")
    .eq("asaas_payment_id", deps.paymentId)
    .maybeSingle();
  if (error) throw error;

  return { status: STATUS[(data as { status?: string } | null)?.status ?? ""] ?? "desconhecido" };
}
