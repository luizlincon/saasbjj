/**
 * Motivo de uma cobrança/tokenização recusada, extraído do erro do Asaas (`Asaas API error: 400 {"errors":[{"code":..,"description":..}]}`).
 * É o texto que o aluno vê ("Transação não autorizada", "Saldo insuficiente"...). Nunca repassa sequências longas de dígitos
 * (se o Asaas ecoar um número de cartão, ele é cortado) e limita o tamanho.
 */
export interface MotivoRecusa {
  codigo: string | null;
  texto: string;
}

export const MOTIVO_PADRAO = "Recusado pela operadora do cartão.";

export function motivoDoAsaas(err: unknown): MotivoRecusa {
  const msg = String((err as { message?: unknown } | null)?.message ?? "");
  const json = msg.slice(msg.indexOf("{"));
  try {
    const erros = (JSON.parse(json) as { errors?: { code?: unknown; description?: unknown }[] }).errors;
    const primeiro = erros?.[0];
    const descricao = typeof primeiro?.description === "string" ? limpar(primeiro.description) : "";
    const codigo = typeof primeiro?.code === "string" ? primeiro.code.replace(/[^\w.-]/g, "").slice(0, 60) : null;
    return { codigo: codigo || null, texto: descricao || MOTIVO_PADRAO };
  } catch {
    return { codigo: null, texto: MOTIVO_PADRAO };
  }
}

function limpar(s: string): string {
  return s.replace(/\d{6,}/g, "…").replace(/\s+/g, " ").trim().slice(0, 140);
}

/** Como fica gravado em `cartoes_salvos.motivo_recusa` e mostrado ao aluno. */
export const formatarMotivo = (m: MotivoRecusa) => (m.codigo ? `${m.texto} (${m.codigo})` : m.texto);
