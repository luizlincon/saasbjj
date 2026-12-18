import { createHmac, timingSafeEqual } from "node:crypto";

/** Apenas servidor: lida com segredos compartilhados com o serviço de reconhecimento da VPS. */

const TERMINAL_ID = /^[A-Za-z0-9_-]{1,32}$/;
const ACADEMIA_ID = /^[0-9a-f]{32}$/;

/** UUID da academia como a VPS espera: 32 hex minúsculos, sem hifens. */
export function academiaParaVps(academiaId: string): string {
  const id = academiaId.replace(/-/g, "").toLowerCase();
  if (!ACADEMIA_ID.test(id)) throw new Error("academia_id inválido");
  return id;
}

/**
 * Token de terminal: `v2.<academia_id>.<terminal_id>.<exp_unix>.<hex>`, onde `academia_id` são 32 hex (o UUID da
 * academia sem hifens) e `hex` = HMAC-SHA256(segredo, "v2.<academia_id>.<terminal_id>.<exp_unix>") em minúsculas.
 * A academia vai dentro da assinatura: o terminal só reconhece e só vê não identificados da própria academia.
 * A VPS só confere a assinatura; o formato é o contrato com `app/vps/tokens.py`.
 */
export function gerarTokenTerminal(
  segredo: string,
  academiaId: string,
  terminalId: string,
  agoraSeg: number,
  validadeSeg = 43200,
): string {
  if (!segredo) throw new Error("Segredo do terminal não configurado");
  if (!TERMINAL_ID.test(terminalId)) throw new Error("terminal_id inválido");
  const exp = Math.floor(agoraSeg) + validadeSeg;
  const base = `v2.${academiaParaVps(academiaId)}.${terminalId}.${exp}`;
  const hex = createHmac("sha256", segredo).update(base).digest("hex");
  return `${base}.${hex}`;
}

/** Comparação em tempo constante. `false` se o segredo esperado não estiver configurado. */
export function segredoConfere(recebido: string | null | undefined, esperado: string | undefined): boolean {
  if (!esperado || !recebido) return false;
  const a = Buffer.from(recebido);
  const b = Buffer.from(esperado);
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}
