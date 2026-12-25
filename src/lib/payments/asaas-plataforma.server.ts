// Server-only. Cliente do Asaas da PLATAFORMA (conta do dono do SaaS), usado só para cobrar as academias.
// Separado do `asaas.server.ts`, que usa a chave de cada ACADEMIA. Chave em `SAAS_ASAAS_API_KEY` (só no .env do servidor).
// URL lazy: o throw por ASAAS_API_URL ausente é na chamada, não no import.
function urlBaseAsaas(): string {
  const explicita = process.env["ASAAS_API_URL"];
  if (explicita) return explicita.replace(/\/+$/, "");
  // P0: em produção a URL é obrigatória e explícita — nunca cair em sandbox (ou produção) por omissão.
  if (process.env["NODE_ENV"] === "production") throw new Error("ASAAS_API_URL não configurada: defina https://www.asaas.com/api/v3 (produção) ou a URL do sandbox no .env.");
  return "https://sandbox.asaas.com/api/v3";
}

async function chamar(endpoint: string, init: RequestInit = {}, chaveDaConta?: string): Promise<any> {
  const chave = chaveDaConta ?? process.env["SAAS_ASAAS_API_KEY"];
  if (!chave) throw new Error("Cobrança do SaaS não configurada (SAAS_ASAAS_API_KEY).");
  const r = await fetch(`${urlBaseAsaas()}${endpoint}`, {
    signal: AbortSignal.timeout(20_000),
    ...init,
    headers: { "Content-Type": "application/json", access_token: chave, ...init.headers },
  });
  if (!r.ok) {
    const corpo = (await r.json().catch(() => ({}))) as { errors?: { code?: string; description?: string }[] };
    // Só código e descrição: a resposta completa pode repetir CPF/CNPJ e e-mail.
    const erros = (corpo.errors ?? []).map((e) => ({ code: e.code, description: e.description }));
    console.error("Asaas (plataforma) erro:", r.status, erros.map((e) => e.code).join(","));
    throw new Error(`Asaas API error: ${r.status} ${JSON.stringify({ errors: erros })}`);
  }
  return r.json();
}

export interface SubcontaCriada {
  id: string;
  /** Aparece UMA vez, só na resposta da criação: guardar na hora (cifrada). */
  apiKey: string;
  walletId: string;
}

export const AsaasPlataforma = {
  /** Abre a conta Asaas de uma academia (subconta da conta do dono do SaaS). O titular recebe o e-mail de ativação do Asaas. */
  async criarSubconta(corpo: Record<string, unknown>): Promise<SubcontaCriada> {
    const r = await chamar("/accounts", { method: "POST", body: JSON.stringify(corpo) });
    if (!r?.id || !r?.apiKey || !r?.walletId) throw new Error("O Asaas não devolveu os dados da subconta.");
    return { id: String(r.id), apiKey: String(r.apiKey), walletId: String(r.walletId) };
  },
  /** Cadastra o webhook DENTRO da subconta (com a chave dela). */
  registrarWebhook(chaveDaSubconta: string, corpo: Record<string, unknown>): Promise<unknown> {
    return chamar("/webhooks", { method: "POST", body: JSON.stringify(corpo) }, chaveDaSubconta);
  },
  /** Webhooks cadastrados na conta da chave (para trocar/remover sem deixar token velho apontando para cá). */
  async listarWebhooks(chaveDaConta: string): Promise<{ id: string; url?: string }[]> {
    const r = await chamar("/webhooks?limit=100", {}, chaveDaConta);
    return (r?.data as never) ?? [];
  },
  deletarWebhook(chaveDaConta: string, id: string): Promise<unknown> {
    return chamar(`/webhooks/${encodeURIComponent(id)}`, { method: "DELETE" }, chaveDaConta);
  },
  /** Reconsulta um pagamento na plataforma (valor/status de verdade, não só o payload do webhook). */
  async buscarPagamento(id: string): Promise<{ id: string; value?: number; status?: string; subscription?: string | null; externalReference?: string | null } | null> {
    try {
      return await chamar(`/payments/${encodeURIComponent(id)}`);
    } catch (e) {
      if (String((e as Error).message).includes("404")) return null;
      throw e;
    }
  },
  /** Assinaturas da plataforma com esta referência (reconciliar órfã criada antes de gravar no banco). */
  async assinaturasPorReferencia(referencia: string): Promise<{ id: string; status?: string; customer?: string }[]> {
    const r = await chamar(`/subscriptions?externalReference=${encodeURIComponent(referencia)}&limit=100`);
    return (r?.data as never) ?? [];
  },
  /** Clientes da plataforma com esta referência (idem, para não duplicar cliente no retry). */
  async clientesPorReferencia(referencia: string): Promise<{ id: string }[]> {
    const r = await chamar(`/customers?externalReference=${encodeURIComponent(referencia)}&limit=100`);
    return (r?.data as never) ?? [];
  },
  criarCliente(d: { name: string; email: string; cpfCnpj: string; externalReference: string }): Promise<{ id: string }> {
    return chamar("/customers", { method: "POST", body: JSON.stringify(d) });
  },
  /** Assinatura mensal; `UNDEFINED` deixa quem paga escolher Pix, boleto ou cartão na fatura. */
  criarAssinatura(d: { customer: string; value: number; nextDueDate: string; description: string; externalReference: string }): Promise<{ id: string }> {
    return chamar("/subscriptions", { method: "POST", body: JSON.stringify({ ...d, billingType: "UNDEFINED", cycle: "MONTHLY" }) });
  },
  atualizarAssinatura(id: string, d: { value: number; description: string }): Promise<{ id: string }> {
    return chamar(`/subscriptions/${encodeURIComponent(id)}`, { method: "PUT", body: JSON.stringify({ ...d, updatePendingPayments: true }) });
  },
  cancelarAssinatura(id: string): Promise<unknown> {
    return chamar(`/subscriptions/${encodeURIComponent(id)}`, { method: "DELETE" });
  },
  /** Faturas da assinatura (a mais recente primeiro): de lá sai o link da fatura. */
  async faturas(id: string): Promise<{ id: string; invoiceUrl?: string; status?: string; dueDate?: string }[]> {
    const r = await chamar(`/subscriptions/${encodeURIComponent(id)}/payments?limit=1`);
    return (r?.data as never) ?? [];
  },
};
