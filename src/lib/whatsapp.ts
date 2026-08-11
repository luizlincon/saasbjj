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

/** Link wa.me pronto para abrir a conversa com a mensagem preenchida. */
export function whatsappLink(phone: string | null | undefined, message: string) {
  if (!phone) return null;
  const digits = onlyDigits(phone);
  if (digits.length < 10) return null;
  
  // Normalização para o padrão internacional do WhatsApp
  const withCountry = digits.startsWith("55") 
    ? digits 
    : (digits.length <= 11 ? `55${digits}` : digits);
    
  return `https://wa.me/${withCountry}?text=${encodeURIComponent(message)}`;
}
