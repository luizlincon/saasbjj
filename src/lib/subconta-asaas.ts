// Regras puras da subconta Asaas de cada academia (fase 8). Nada aqui fala com o Asaas nem com o banco.
import { cpfValido } from "@/lib/matricula-massa";

export const TIPOS_DE_EMPRESA = ["MEI", "LIMITED", "INDIVIDUAL", "ASSOCIATION"] as const;
export type TipoDeEmpresa = (typeof TIPOS_DE_EMPRESA)[number];

export interface EntradaDaSubconta {
  /** Nome da pessoa ou razão social. */
  nome: string;
  email: string;
  /** CPF (11) ou CNPJ (14), com ou sem pontuação. */
  cpfCnpj: string;
  telefone: string;
  cep: string;
  endereco: string;
  numero: string;
  bairro: string;
  /** Faturamento (ou renda) mensal estimado em reais: o Asaas exige. */
  faturamentoMensal: number;
  /** Só CNPJ. */
  tipoEmpresa?: TipoDeEmpresa | undefined;
  /** Só CPF (AAAA-MM-DD). */
  nascimento?: string | undefined;
}

export type ErrosDaSubconta = Partial<Record<keyof EntradaDaSubconta, string>>;

export const soDigitos = (v: string): string => v.replace(/\D/g, "");
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

/** CNPJ com os dois dígitos verificadores. */
export function cnpjValido(valor: string): boolean {
  const c = soDigitos(valor);
  if (c.length !== 14 || /^(\d)\1+$/.test(c)) return false;
  const dv = (base: string, pesos: number[]) => {
    const soma = base.split("").reduce((s, d, i) => s + Number(d) * pesos[i]!, 0);
    const r = soma % 11;
    return r < 2 ? 0 : 11 - r;
  };
  const d1 = dv(c.slice(0, 12), [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]);
  const d2 = dv(c.slice(0, 13), [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]);
  return d1 === Number(c[12]) && d2 === Number(c[13]);
}

export function validarSubconta(e: EntradaDaSubconta): ErrosDaSubconta {
  const erros: ErrosDaSubconta = {};
  if (e.nome.trim().length < 3 || e.nome.trim().length > 120) erros.nome = "Informe o nome ou a razão social.";
  if (!EMAIL.test(e.email.trim()) || e.email.length > 160) erros.email = "E-mail inválido.";
  const doc = soDigitos(e.cpfCnpj);
  if (doc.length === 11) {
    if (!cpfValido(doc)) erros.cpfCnpj = "CPF inválido.";
    if (!e.nascimento || !/^\d{4}-\d{2}-\d{2}$/.test(e.nascimento)) erros.nascimento = "Informe a data de nascimento.";
  } else if (doc.length === 14) {
    if (!cnpjValido(doc)) erros.cpfCnpj = "CNPJ inválido.";
    if (!e.tipoEmpresa || !TIPOS_DE_EMPRESA.includes(e.tipoEmpresa)) erros.tipoEmpresa = "Escolha o tipo da empresa.";
  } else {
    erros.cpfCnpj = "Informe um CPF (11 dígitos) ou CNPJ (14 dígitos).";
  }
  const tel = soDigitos(e.telefone);
  if (tel.length < 10 || tel.length > 11) erros.telefone = "Telefone com DDD.";
  if (soDigitos(e.cep).length !== 8) erros.cep = "CEP com 8 dígitos.";
  if (e.endereco.trim().length < 3) erros.endereco = "Informe a rua.";
  if (!e.numero.trim()) erros.numero = "Informe o número (ou S/N).";
  if (e.bairro.trim().length < 2) erros.bairro = "Informe o bairro.";
  if (!Number.isFinite(e.faturamentoMensal) || e.faturamentoMensal <= 0 || e.faturamentoMensal > 10_000_000) erros.faturamentoMensal = "Informe o faturamento mensal estimado.";
  return erros;
}

export const temErrosDaSubconta = (e: ErrosDaSubconta): boolean => Object.keys(e).length > 0;

export interface WebhookDaSubconta {
  url: string;
  authToken: string;
  email: string;
}

/** Eventos de cobrança que o portal trata (os mesmos que a academia marcaria à mão no painel do Asaas). */
export const EVENTOS_DO_WEBHOOK = [
  "PAYMENT_RECEIVED",
  "PAYMENT_CONFIRMED",
  "PAYMENT_OVERDUE",
  "PAYMENT_REFUNDED",
  "PAYMENT_DELETED",
  "PAYMENT_CREDIT_CARD_CAPTURE_REFUSED",
  "PIX_AUTOMATIC_RECURRING_AUTHORIZATION_ACTIVATED",
  "PIX_AUTOMATIC_RECURRING_AUTHORIZATION_REFUSED",
  "PIX_AUTOMATIC_RECURRING_AUTHORIZATION_CANCELLED",
  "PIX_AUTOMATIC_RECURRING_AUTHORIZATION_EXPIRED",
] as const;

/** Corpo do `POST /accounts` do Asaas. */
export function montarSubconta(e: EntradaDaSubconta): Record<string, unknown> {
  const doc = soDigitos(e.cpfCnpj);
  const base: Record<string, unknown> = {
    name: e.nome.trim(),
    email: e.email.trim().toLowerCase(),
    cpfCnpj: doc,
    mobilePhone: soDigitos(e.telefone),
    incomeValue: Math.round(e.faturamentoMensal * 100) / 100,
    address: e.endereco.trim(),
    addressNumber: e.numero.trim(),
    province: e.bairro.trim(),
    postalCode: soDigitos(e.cep),
  };
  if (doc.length === 14) base["companyType"] = e.tipoEmpresa;
  else base["birthDate"] = e.nascimento;
  return base;
}

/** Corpo do `POST /webhooks` (na subconta). */
export function montarWebhook(w: WebhookDaSubconta): Record<string, unknown> {
  return {
    name: "FlowFight Academy",
    url: w.url,
    email: w.email,
    enabled: true,
    interrupted: false,
    apiVersion: 3,
    authToken: w.authToken,
    sendType: "SEQUENTIALLY",
    events: [...EVENTOS_DO_WEBHOOK],
  };
}

/** Comissão da plataforma sobre cada cobrança (`SAAS_COMISSAO_PERCENTUAL`). Vazio/0/inválido = sem comissão. Teto de 30%. */
export function percentualDaComissao(bruto: string | undefined): number | null {
  if (!bruto) return null;
  const n = Number(bruto.replace(",", "."));
  if (!Number.isFinite(n) || n <= 0 || n > 30) return null;
  return Math.round(n * 100) / 100;
}

/** Linha de split que manda a comissão para a carteira da plataforma. `undefined` = sem split. */
export function splitDaPlataforma(percentual: number | null, walletIdDaPlataforma: string | undefined): { walletId: string; percentualValue: number }[] | undefined {
  if (!percentual || !walletIdDaPlataforma || !/^[0-9a-f-]{8,64}$/i.test(walletIdDaPlataforma)) return undefined;
  return [{ walletId: walletIdDaPlataforma, percentualValue: percentual }];
}
