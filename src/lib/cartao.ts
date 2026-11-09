/**
 * Cartão de crédito: conferências do formulário (puras, só no navegador e no servidor antes de falar com o Asaas).
 * O número do cartão nunca é guardado nem registrado: passa direto para o Asaas, que devolve um token.
 */

export type Bandeira = "visa" | "mastercard" | "amex" | "elo" | "hipercard" | "diners" | "desconhecida";

export const digitos = (v: string | null | undefined) => (v ?? "").replace(/\D/g, "");

/** Algoritmo de Luhn: pega número digitado errado antes de gastar uma chamada ao Asaas. */
export function luhnValido(numero: string): boolean {
  const n = digitos(numero);
  if (n.length < 13 || n.length > 19) return false;
  let soma = 0;
  for (let i = 0; i < n.length; i++) {
    let d = Number(n[n.length - 1 - i]);
    if (i % 2 === 1) {
      d *= 2;
      if (d > 9) d -= 9;
    }
    soma += d;
  }
  return soma % 10 === 0;
}

export function bandeiraDe(numero: string): Bandeira {
  const n = digitos(numero);
  if (/^(4011|4312|4389|4514|4576|5041|5066|5067|509|6277|6362|6363|650|6516|6550)/.test(n)) return "elo";
  if (/^(606282|3841)/.test(n)) return "hipercard";
  if (/^4/.test(n)) return "visa";
  if (/^(5[1-5]|2[2-7])/.test(n)) return "mastercard";
  if (/^3[47]/.test(n)) return "amex";
  if (/^3(0[0-5]|[68])/.test(n)) return "diners";
  return "desconhecida";
}

export const ROTULO_BANDEIRA: Record<Bandeira, string> = {
  visa: "Visa",
  mastercard: "Mastercard",
  amex: "American Express",
  elo: "Elo",
  hipercard: "Hipercard",
  diners: "Diners",
  desconhecida: "Cartão",
};

/** `4111111111111111` → `4111 1111 1111 1111` (amex 4-6-5). */
export function mascaraNumero(v: string): string {
  const n = digitos(v).slice(0, 19);
  if (/^3[47]/.test(n)) return [n.slice(0, 4), n.slice(4, 10), n.slice(10, 15)].filter(Boolean).join(" ");
  return n.replace(/(.{4})/g, "$1 ").trim();
}

export function mascaraValidade(v: string): string {
  const n = digitos(v).slice(0, 4);
  return n.length > 2 ? `${n.slice(0, 2)}/${n.slice(2)}` : n;
}

export interface DadosCartao {
  nome: string;
  numero: string;
  validade: string; // MM/AA
  ccv: string;
  cep: string;
  numeroEndereco: string;
}

export interface CartaoPronto {
  holderName: string;
  number: string;
  expiryMonth: string;
  expiryYear: string;
  ccv: string;
  postalCode: string;
  addressNumber: string;
}

export function validarCartao(c: DadosCartao, hoje = new Date()): { ok: true; cartao: CartaoPronto } | { ok: false; erro: string } {
  const nome = c.nome.trim().replace(/\s+/g, " ");
  if (nome.length < 3 || !nome.includes(" ")) return { ok: false, erro: "Informe o nome como está escrito no cartão." };
  if (!luhnValido(c.numero)) return { ok: false, erro: "O número do cartão parece errado. Confira os dígitos." };
  const [mm, aa] = c.validade.split("/");
  const mes = Number(mm);
  const ano = 2000 + Number(aa);
  if (!(mes >= 1 && mes <= 12) || !Number.isFinite(ano)) return { ok: false, erro: "Validade inválida. Use MM/AA." };
  const vence = new Date(ano, mes, 0, 23, 59, 59); // último dia do mês de validade
  if (vence < hoje) return { ok: false, erro: "Este cartão está vencido." };
  const ccv = digitos(c.ccv);
  const exigido = bandeiraDe(c.numero) === "amex" ? 4 : 3;
  if (ccv.length !== exigido) return { ok: false, erro: `O código de segurança tem ${exigido} dígitos.` };
  if (digitos(c.cep).length !== 8) return { ok: false, erro: "Informe o CEP do endereço de cobrança do cartão (8 dígitos)." };
  if (!c.numeroEndereco.trim()) return { ok: false, erro: "Informe o número do endereço de cobrança." };
  return {
    ok: true,
    cartao: {
      holderName: nome,
      number: digitos(c.numero),
      expiryMonth: String(mes).padStart(2, "0"),
      expiryYear: String(ano),
      ccv,
      postalCode: digitos(c.cep),
      addressNumber: c.numeroEndereco.trim().slice(0, 10),
    },
  };
}
