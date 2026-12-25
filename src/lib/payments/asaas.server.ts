// src/lib/payments/asaas.server.ts
// Este arquivo contém a lógica de baixo nível para comunicação com a API do Asaas.

// `ASAAS_API_URL` explícita; em produção é obrigatória (P0), em dev/teste cai no sandbox.
// Lazy: o throw é na CHAMADA, não no import (importar o módulo não derruba rota que nem usa Asaas).
function urlBaseAsaas(): string {
  const explicita = process.env["ASAAS_API_URL"];
  if (explicita) return explicita.replace(/\/+$/, "");
  // P0: em produção a URL é obrigatória e explícita — nunca cair em sandbox (ou produção) por omissão.
  if (process.env["NODE_ENV"] === "production") throw new Error("ASAAS_API_URL não configurada: defina https://www.asaas.com/api/v3 (produção) ou a URL do sandbox no .env.");
  return "https://sandbox.asaas.com/api/v3";
}

const ASAAS_TIMEOUT_MS = 20000;

async function asaasFetch(endpoint: string, options: RequestInit = {}) {
  // SaaS: a chave é da ACADEMIA do contexto (cifrada no banco); sem contexto, recusa (P0).
  const { chaveDoAsaas } = await import("@/services/integracoes.server");
  const apiKey = await chaveDoAsaas();

  const response = await fetch(`${urlBaseAsaas()}${endpoint}`, {
    // Tempo limite por chamada: sem ele, um Asaas travado prende a requisição (e o lote em massa) indefinidamente.
    signal: AbortSignal.timeout(ASAAS_TIMEOUT_MS),
    ...options,
    headers: {
      "Content-Type": "application/json",
      "access_token": apiKey,
      ...options.headers,
    },
  });

  if (!response.ok) {
    // Rotas de cartão recebem os dados do cartão: a resposta de erro pode repeti-los, então nem entra no log nem na mensagem.
    if (endpoint.startsWith("/creditCard")) {
      console.error("Asaas API Error (cartão):", response.status);
      const corpo = (await response.json().catch(() => ({}))) as { errors?: { code?: string; description?: string }[] };
      const primeiro = corpo.errors?.[0];
      // Só código e descrição (o que o aluno precisa ver); o resto da resposta é descartado.
      throw new Error(`Asaas API error: ${response.status} ${JSON.stringify({ errors: [{ code: primeiro?.code, description: primeiro?.description }] })}`);
    }
    const errorData = (await response.json().catch(() => ({}))) as { errors?: { code?: string; description?: string }[] };
    // Só código e descrição do erro: a resposta completa pode repetir CPF, e-mail e telefone do cliente.
    const erros = (errorData.errors ?? []).map((e) => ({ code: e.code, description: e.description }));
    console.error("Asaas API Error:", response.status, erros.map((e) => e.code).join(","));
    throw new Error(`Asaas API error: ${response.status} ${JSON.stringify({ errors: erros })}`);
  }

  return response.json();
}

export type AsaasCustomerInput = {
  name: string;
  cpfCnpj: string;
  email: string | undefined;
  mobilePhone: string | undefined;
};

export const AsaasClient = {
  /** Dados do cliente no Asaas (nome e CPF/CNPJ). */
  async buscarCliente(id: string): Promise<{ id: string; name?: string; cpfCnpj?: string } | null> {
    const r = await asaasFetch(`/customers/${encodeURIComponent(id)}`);
    return r?.id ? r : null;
  },

  async getOrCreateCustomer(data: AsaasCustomerInput) {
    const cpf = data.cpfCnpj.replace(/\D/g, "");
    const customers = await asaasFetch(`/customers?cpfCnpj=${cpf}`);
    if (customers.data && customers.data.length > 0) {
      return customers.data[0];
    }
    const criado = await asaasFetch("/customers", {
      method: "POST",
      body: JSON.stringify({ ...data, cpfCnpj: cpf }),
    });
    // SMS do Asaas é cobrado (R$ 0,99 cada): cliente novo já nasce sem SMS, voz, WhatsApp e e-mail do Asaas (e-mail e SMS são um pacote de R$ 0,99 por cobrança recebida). Os avisos são do portal.
    if (criado?.id) await AsaasClient.desligarNotificacoesPagas(String(criado.id)).catch((e) => console.error("[asaas] não consegui desligar o SMS do cliente", criado.id, e));
    return criado;
  },

  /**
   * Desliga TODAS as notificações do Asaas (SMS, ligação, WhatsApp e e-mail) do cliente e de nós. E-mail e SMS são um pacote cobrado
   * (R$ 0,99 por cobrança recebida); os avisos são do portal. Idempotente.
   */
  async desligarNotificacoesPagas(customerId: string): Promise<number> {
    const r = await asaasFetch(`/customers/${customerId}/notifications`);
    const ligadas = ((r?.data ?? []) as Array<Record<string, unknown>>).filter(
      (n) =>
        !n["deleted"] &&
        (n["smsEnabledForCustomer"] || n["phoneCallEnabledForCustomer"] || n["whatsappEnabledForCustomer"] || n["smsEnabledForProvider"] || n["emailEnabledForCustomer"] || n["emailEnabledForProvider"]),
    );
    if (ligadas.length === 0) return 0;
    await asaasFetch("/notifications/batch", {
      method: "PUT",
      body: JSON.stringify({
        customer: customerId,
        notifications: ligadas.map((n) => ({
          id: n["id"],
          enabled: n["enabled"],
          emailEnabledForProvider: false,
          emailEnabledForCustomer: false,
          smsEnabledForProvider: false,
          smsEnabledForCustomer: false,
          phoneCallEnabledForCustomer: false,
          whatsappEnabledForCustomer: false,
        })),
      }),
    });
    return ligadas.length;
  },

  /**
   * Guarda o cartão no Asaas e devolve só o token (+ bandeira e 4 últimos dígitos). Os dados do cartão passam por aqui e
   * seguem direto: nunca são registrados nem gravados. Em produção o Asaas precisa habilitar a tokenização na conta.
   */
  async tokenizarCartao(data: {
    customer: string;
    creditCard: { holderName: string; number: string; expiryMonth: string; expiryYear: string; ccv: string };
    creditCardHolderInfo: { name: string; email: string; cpfCnpj: string; postalCode: string; addressNumber: string; mobilePhone?: string };
    remoteIp: string;
  }): Promise<{ token: string; brand: string | null; last4: string | null }> {
    const r = await asaasFetch("/creditCard/tokenizeCreditCard", { method: "POST", body: JSON.stringify(data) });
    if (!r?.creditCardToken) throw new Error("Asaas não devolveu o token do cartão");
    const final = String(r.creditCardNumber ?? "").replace(/\D/g, "").slice(-4);
    return { token: String(r.creditCardToken), brand: r.creditCardBrand ? String(r.creditCardBrand).toLowerCase() : null, last4: final.length === 4 ? final : null };
  },

  /** Acha a cobrança já criada para uma referência (evita cobrar o cartão duas vezes se uma tentativa anterior expirou). */
  async buscarPagamentoPorReferencia(
    referencia: string,
  ): Promise<{ id: string; status?: string | null; invoiceUrl?: string | null } | null> {
    const r = await asaasFetch(`/payments?externalReference=${encodeURIComponent(referencia)}&limit=1`);
    const p = r?.data?.[0];
    return p?.id ? { id: String(p.id), status: p.status ?? null, invoiceUrl: p.invoiceUrl ?? null } : null;
  },

  async createSubscription(data: {
    customer: string;
    billingType: "PIX" | "CREDIT_CARD" | "BOLETO" | "UNDEFINED";
    value: number;
    nextDueDate: string;
    cycle: "MONTHLY" | "SEMIANNUALLY" | "ANNUALLY";
    description: string;
    creditCard?: {
      holderName: string;
      number: string;
      expiryMonth: string;
      expiryYear: string;
      ccv: string;
    };
    creditCardToken?: string | null;
  }) {
    const { splitDaComissao } = await import("@/services/integracoes.server");
    const split = await splitDaComissao();
    return asaasFetch("/subscriptions", {
      method: "POST",
      body: JSON.stringify(split ? { ...data, split } : data),
    });
  },

  async createPayment(data: {
    customer: string;
    billingType: "PIX" | "CREDIT_CARD" | "BOLETO" | "UNDEFINED";
    value: number;
    dueDate: string;
    description: string;
    creditCardToken?: string | null;
    /** Cobrança com token exige o IP do dispositivo de quem autorizou o cartão (não o do servidor). */
    remoteIp?: string;
    fine?: { value: number };
    interest?: { value: number };
    externalReference?: string;
    /** Pix Automático: liga a cobrança à autorização ATIVA, e o banco do aluno debita sozinho no vencimento. */
    pixAutomaticAuthorizationId?: string;
  }) {
    // Comissão da plataforma (só academia com subconta e variáveis no .env): vai no split, o resto cai direto na academia.
    const { splitDaComissao } = await import("@/services/integracoes.server");
    const split = await splitDaComissao();
    const payment = await asaasFetch("/payments", {
      method: "POST",
      body: JSON.stringify(split ? { ...data, split } : data),
    });

    // O Asaas NÃO devolve o QR Code PIX na criação da cobrança: ele vem de uma segunda chamada. Sem isso a tela de
    // pagamento mostrava "QR Code indisponível". Se o QR falhar, a cobrança continua valendo (há o link da fatura).
    // Cobrança de Pix Automático é debitada pelo banco: não há QR Code para o aluno pagar.
    if (data.billingType === "PIX" && payment?.id && !payment.pixQrCode && !data.pixAutomaticAuthorizationId) {
      try {
        const qr = await asaasFetch(`/payments/${encodeURIComponent(payment.id)}/pixQrCode`);
        return { ...payment, pixQrCode: qr.encodedImage ?? null, pixCopyPaste: qr.payload ?? null };
      } catch (err) {
        console.error("Asaas: QR Code PIX indisponível para", payment.id, err);
      }
    }
    return payment;
  },

  /**
   * Pix Automático (jornada 3): cria a autorização junto com o QR Code do 1º pagamento. O aluno paga esse QR e autoriza os
   * débitos seguintes no mesmo passo. A autorização só fica ATIVA quando o banco dele confirma (webhook).
   */
  async createPixAutomaticAuthorization(data: {
    customerId: string;
    contractId: string;
    startDate: string;
    description: string;
    minLimitValue: number;
    immediateQrCode: { expirationSeconds: number; originalValue: number; description: string };
  }): Promise<{ id: string; payload: string | null; encodedImage: string | null; status: string }> {
    const r = await asaasFetch("/pix/automatic/authorizations", {
      method: "POST",
      body: JSON.stringify({
        frequency: "MONTHLY",
        contractId: data.contractId,
        startDate: data.startDate,
        customerId: data.customerId,
        description: data.description.slice(0, 35),
        minLimitValue: data.minLimitValue,
        paymentCreationMode: "MANUAL",
        retryPolicy: "ALLOW_THREE_IN_SEVEN_DAYS",
        immediateQrCode: data.immediateQrCode,
      }),
    });
    return { id: r.id, payload: r.payload ?? null, encodedImage: r.encodedImage ?? null, status: r.status ?? "CREATED" };
  },

  /** Cancela a autorização de Pix Automático (novos débitos deixam de ser agendados). */
  async cancelPixAutomaticAuthorization(authorizationId: string) {
    return asaasFetch(`/pix/automatic/authorizations/${encodeURIComponent(authorizationId)}`, { method: "DELETE" });
  },

  /** QR Code e "copia e cola" do PIX de uma cobrança já criada (2ª via). */
  async getPixQrCode(paymentId: string): Promise<{ payload?: string | null; encodedImage?: string | null }> {
    return asaasFetch(`/payments/${encodeURIComponent(paymentId)}/pixQrCode`);
  },

  /** Atualiza multa e juros de uma cobrança ainda não paga. */
  async updatePayment(
    paymentId: string,
    data: { fine?: { value: number }; interest?: { value: number }; billingType?: "PIX" | "BOLETO" | "UNDEFINED"; dueDate?: string; value?: number },
  ) {
    return asaasFetch(`/payments/${encodeURIComponent(paymentId)}`, { method: "PUT", body: JSON.stringify(data) });
  },

  /** Paga uma cobrança em aberto com o cartão salvo (token). O Asaas captura na hora; recusa = HTTP 400. */
  async pagarComToken(paymentId: string, data: { creditCardToken: string; remoteIp: string }): Promise<{ id: string; status?: string | null }> {
    return asaasFetch(`/payments/${encodeURIComponent(paymentId)}/payWithCreditCard`, { method: "POST", body: JSON.stringify(data) });
  },

  /** Situação atual de um pagamento (para a conciliação com o webhook). */
  async buscarPagamento(paymentId: string): Promise<{ id: string; status?: string | null; deleted?: boolean | null; dueDate?: string | null; value?: number | null }> {
    return asaasFetch(`/payments/${encodeURIComponent(paymentId)}`);
  },

  /** Cancela (remove) uma cobrança ainda não paga. Usado para desfazer uma cobrança criada mas não gravada. */
  async deletePayment(paymentId: string) {
    return asaasFetch(`/payments/${encodeURIComponent(paymentId)}`, { method: "DELETE" });
  },

  /** Saldo disponível da conta (a conta é compartilhada com outros projetos: o repasse nunca leva mais do que o recebido aqui). */
  async saldo(): Promise<number> {
    const r = await asaasFetch("/finance/balance");
    return Number(r?.balance ?? 0);
  },

  /**
   * Transferência Pix para uma chave. Exige chave de API com permissão de saque e o mecanismo de segurança do Asaas apontando
   * para `/api/public/asaas-validacao-saque`. A transferência só sai depois que o portal aprova (ver `repasse.server.ts`).
   */
  async transferirPix(data: {
    value: number;
    pixAddressKey: string;
    pixAddressKeyType: "CPF" | "CNPJ" | "EMAIL" | "PHONE" | "EVP";
    description: string;
    externalReference: string;
  }): Promise<{ id: string; status?: string | null }> {
    return asaasFetch("/transfers", { method: "POST", body: JSON.stringify({ ...data, operationType: "PIX" }) });
  },

  /** Situação de uma transferência já pedida (PENDING, BANK_PROCESSING, DONE, CANCELLED, FAILED). */
  async buscarTransferencia(transferId: string): Promise<{ id: string; status?: string | null; failReason?: string | null }> {
    return asaasFetch(`/transfers/${encodeURIComponent(transferId)}`);
  },

  async receiveInCash(paymentId: string, data: {
    paymentDate: string;
    value: number;
    notifyCustomer: boolean;
  }) {
    return asaasFetch(`/payments/${paymentId}/receiveInCash`, {
      method: "POST",
      body: JSON.stringify(data),
    });
  }
};
