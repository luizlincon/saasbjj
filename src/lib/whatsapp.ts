import { onlyDigits } from "./format";

export type TemplateVars = Record<string, string>;

/** Substitui {{chave}} pelos valores fornecidos. */
export function renderTemplate(body: string, vars: TemplateVars) {
  return body.replace(/\{\{\s*([a-z_]+)\s*\}\}/gi, (_m, key: string) => vars[key] ?? "");
}

/** Link wa.me pronto para abrir a conversa com a mensagem preenchida. */
export function whatsappLink(phone: string | null | undefined, message: string) {
  const digits = onlyDigits(phone ?? "");
  const withCountry = digits.length <= 11 ? `55${digits}` : digits;
  return `https://wa.me/${withCountry}?text=${encodeURIComponent(message)}`;
}
