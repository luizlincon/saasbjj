// src/lib/payments/asaas.server.ts
// Este arquivo contém a lógica de baixo nível para comunicação com a API do Asaas.

const ASAAS_API_URL = process.env['NODE_ENV'] === "production" 
  ? "https://www.asaas.com/api/v3" 
  : "https://sandbox.asaas.com/api/v3";

async function asaasFetch(endpoint: string, options: RequestInit = {}) {
  const apiKey = process.env["ASAAS_API_KEY"];
  if (!apiKey) throw new Error("ASAAS_API_KEY is not configured");

  const response = await fetch(`${ASAAS_API_URL}${endpoint}`, {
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
    // Buscar por CPF primeiro
    const customers = await asaasFetch(`/customers?cpfCnpj=${data.cpfCnpj}`);
    if (customers.data && customers.data.length > 0) {
      return customers.data[0];
    }
    // Criar novo
    return asaasFetch("/customers", {
      method: "POST",
      body: JSON.stringify(data),
    });
  },

  async createSubscription(data: {
    customer: string;
    billingType: "PIX" | "CREDIT_CARD" | "BOLETO";
    value: number;
    nextDueDate: string;
    cycle: "MONTHLY" | "SEMIANNUALLY" | "ANNUALLY";
    description: string;
  }) {
    return asaasFetch("/subscriptions", {
      method: "POST",
      body: JSON.stringify(data),
    });
  },

  async createPayment(data: {
    customer: string;
    billingType: "PIX" | "CREDIT_CARD" | "BOLETO";
    value: number;
    dueDate: string;
    description: string;
  }) {
    return asaasFetch("/payments", {
      method: "POST",
      body: JSON.stringify(data),
    });
  }
};
