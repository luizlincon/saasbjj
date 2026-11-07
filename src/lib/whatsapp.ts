import { onlyDigits } from "./format";

export type TemplateVars = {
  nome: string;
  plano: string;
  data_vencimento: string;
  dias_atraso: string;
  link_regularizacao: string;
  [key: string]: string;
};

/** Substitui {{chave}} pelos valores fornecidos. */
export function renderTemplate(body: string, vars: Partial<TemplateVars>) {
  return body.replace(/\{\{\s*([a-z_]+)\s*\}\}/gi, (_m, key: string) => {
    const val = vars[key];
    return val !== undefined && val !== null ? String(val) : "";
  });
}

/**
 * Telefone brasileiro no padrão internacional do WhatsApp (só dígitos, com `55`), ou `null` se não parece
 * um telefone de verdade. Decide pelo tamanho, não pelo prefixo: DDD 55 (RS) também começa com "55".
 */
export function normalizarTelefone(bruto: string | null | undefined): string | null {
  if (!bruto) return null;
  const digitos = onlyDigits(bruto);

  let nacional: string;
  if (digitos.length === 10 || digitos.length === 11) nacional = digitos;
  else if ((digitos.length === 12 || digitos.length === 13) && digitos.startsWith("55"))
    nacional = digitos.slice(2);
  else return null;

  const ddd = nacional.slice(0, 2);
  const local = nacional.slice(2);
  if (ddd.includes("0")) return null; // DDD vai de 11 a 99, sem zero
  if (local.length === 9 && !local.startsWith("9")) return null; // celular começa com 9
  if (/^(\d)\1+$/.test(nacional)) return null; // 11111111111, 0000000000...
  return `55${nacional}`;
}

/** E-mail aparado e em minúsculas, ou `null` se não tem a forma `algo@dominio.tld`. */
export function emailValido(bruto: string | null | undefined): string | null {
  const email = (bruto ?? "").trim().toLowerCase();
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ? email : null;
}

/** Link wa.me pronto para abrir a conversa com a mensagem preenchida. */
export function whatsappLink(phone: string | null | undefined, message: string) {
  const numero = normalizarTelefone(phone);
  if (!numero) return null;
  return `https://wa.me/${numero}?text=${encodeURIComponent(message)}`;
}
