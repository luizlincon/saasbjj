// src/lib/payments/asaas.server.ts
// Este arquivo contém a lógica de baixo nível para comunicação com a API do Asaas.

// `ASAAS_API_URL` permite apontar para outro endereço (ex.: um Asaas simulado nos testes). Sem ela: produção ou sandbox.
const ASAAS_API_URL = process.env['ASAAS_API_URL'] ?? (process.env['NODE_ENV'] === "production"
  ? "https://www.asaas.com/api/v3"
  : "https://sandbox.asaas.com/api/v3");

const ASAAS_TIMEOUT_MS = 20000;

async function asaasFetch(endpoint: string, options: RequestInit = {}) {
  const apiKey = process.env["ASAAS_API_KEY"];
  if (!apiKey) throw new Error("ASAAS_API_KEY is not configured");

  const response = await fetch(`${ASAAS_API_URL}${endpoint}`, {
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
    const errorData = await response.json().catch(() => ({}));
    console.error("Asaas API Error:", errorData);
    throw new Error(`Asaas API error: ${response.status} ${JSON.stringify(errorData)}`);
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
  async getOrCreateCustomer(data: AsaasCustomerInput) {
    const cpf = data.cpfCnpj.replace(/\D/g, "");
    const customers = await asaasFetch(`/customers?cpfCnpj=${cpf}`);
    if (customers.data && customers.data.length > 0) {
      return customers.data[0];
    }
    return asaasFetch("/customers", {
      method: "POST",
      body: JSON.stringify({ ...data, cpfCnpj: cpf }),
    });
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
    return asaasFetch("/subscriptions", {
      method: "POST",
      body: JSON.stringify(data),
    });
  },

  async createPayment(data: {
    customer: string;
    billingType: "PIX" | "CREDIT_CARD" | "BOLETO" | "UNDEFINED";
    value: number;
    dueDate: string;
    description: string;
    creditCardToken?: string | null;
    fine?: { value: number };
    interest?: { value: number };
    externalReference?: string;
    /** Pix Automático: liga a cobrança à autorização ATIVA, e o banco do aluno debita sozinho no vencimento. */
    pixAutomaticAuthorizationId?: string;
  }) {
    const payment = await asaasFetch("/payments", {
      method: "POST",
      body: JSON.stringify(data),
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
  async updatePayment(paymentId: string, data: { fine?: { value: number }; interest?: { value: number } }) {
    return asaasFetch(`/payments/${encodeURIComponent(paymentId)}`, { method: "PUT", body: JSON.stringify(data) });
  },

  /** Cancela (remove) uma cobrança ainda não paga. Usado para desfazer uma cobrança criada mas não gravada. */
  async deletePayment(paymentId: string) {
    return asaasFetch(`/payments/${encodeURIComponent(paymentId)}`, { method: "DELETE" });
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
