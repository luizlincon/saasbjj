/**
 * Regras puras de resiliência do terminal (sem React nem DOM), para serem testadas:
 * timeout de rede, detecção de sessão expirada e política de religar a câmera.
 */

/** O quadro é pequeno e o serviço fica na mesma rede/VPS: passou disto, a conexão está pendurada. */
export const TIMEOUT_RECONHECER_MS = 4000;
export const TIMEOUT_CONTEXTO_MS = 5000;

export type ResultadoRequisicao = { ok: true; res: Response } | { ok: false; motivo: "timeout" | "rede" };

/**
 * `fetch` com prazo. Estouro ou falha de rede viram resultado (nunca exceção), para o chamador tratar como
 * `vps_indisponivel` e LIBERAR o que estiver preso (ex.: a trava de "um quadro por vez").
 */
export async function requisitar(
  fetchImpl: typeof fetch,
  url: string,
  init: RequestInit,
  timeoutMs: number,
): Promise<ResultadoRequisicao> {
  try {
    const res = await fetchImpl(url, { ...init, signal: AbortSignal.timeout(timeoutMs) });
    return { ok: true, res };
  } catch (erro) {
    const nome = (erro as { name?: string } | null)?.name;
    return { ok: false, motivo: nome === "TimeoutError" || nome === "AbortError" ? "timeout" : "rede" };
  }
}

/** Erro de autenticação vindo das server functions (middleware `requireSupabaseAuth`) ou do Supabase: a sessão acabou. */
export function ehErroDeSessao(erro: unknown): boolean {
  if (erro && typeof erro === "object" && "status" in erro && (erro as { status?: unknown }).status === 401) return true;
  const mensagem = erro instanceof Error ? erro.message : typeof erro === "string" ? erro : "";
  return /unauthorized|jwt expired|invalid (jwt|token)|not authenticated|sem sess[aã]o/i.test(mensagem);
}

// --------------------------------------------------------------------------
// Câmera
// --------------------------------------------------------------------------

export type EstadoCamera = "initializing" | "waiting" | "denied" | "unavailable" | "busy" | "error";

/** De quanto em quanto tempo o terminal tenta religar sozinho uma câmera que caiu ou foi negada. */
export const RELIGAR_CAMERA_MS = 10_000;

/** Qualquer estado de falha tenta de novo sozinho; o botão "Tentar novamente" continua valendo. */
export function deveReligarCamera(estado: EstadoCamera): boolean {
  return estado === "denied" || estado === "unavailable" || estado === "busy" || estado === "error";
}

/** Traduz o erro do `getUserMedia`. `OverconstrainedError` pede nova tentativa SEM `deviceId exact`. */
export function classificarErroCamera(nome: string | undefined): EstadoCamera | "restricao" {
  switch (nome) {
    case "OverconstrainedError":
    case "ConstraintNotSatisfiedError":
      return "restricao";
    case "NotAllowedError":
    case "PermissionDeniedError":
    case "SecurityError":
      return "denied";
    case "NotFoundError":
    case "DevicesNotFoundError":
      return "unavailable";
    case "NotReadableError":
    case "TrackStartError":
    case "AbortError":
      return "busy";
    default:
      return "error";
  }
}

/**
 * O selo "CÂMERA ATIVA" só vale se o vídeo está mesmo entregando quadros novos: `currentTime` avançou desde a
 * última checagem (câmera travada/desconectada mantém o último quadro congelado).
 */
export function videoAvancou(anterior: number | null, atual: number): boolean {
  return anterior === null ? atual > 0 : atual > anterior;
}
