interface CobrancaDaLista {
  status: string;
  due_date: string;
  enrollment_id?: string | null;
  product_id?: string | null;
}

/**
 * Lista financeira da ficha sem repetição: uma mensalidade cancelada que já foi SUBSTITUÍDA por outra cobrança (não cancelada) da mesma
 * matrícula e do mesmo vencimento (acontece ao reativar uma matrícula) some da tela. Só esconde; nada é apagado do banco nem do
 * Asaas, e a cancelada sem substituta continua aparecendo como histórico.
 */
export function semCanceladasSubstituidas<T extends CobrancaDaLista>(cobrancas: T[]): T[] {
  const ativas = new Set(
    cobrancas.filter((c) => c.status !== "cancelado" && !c.product_id && c.enrollment_id).map((c) => `${c.enrollment_id}|${c.due_date}`),
  );
  return cobrancas.filter((c) => !(c.status === "cancelado" && !c.product_id && c.enrollment_id && ativas.has(`${c.enrollment_id}|${c.due_date}`)));
}
