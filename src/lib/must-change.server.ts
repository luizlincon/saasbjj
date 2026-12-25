// Server-only. P0: must_change_password imposto no SERVIDOR, não só na UI.
// Quem entrou com senha provisória não chama server function nenhuma (exceto confirmar a troca e a
// recuperação pública) até trocar. Leitura direta via PostgREST continua regida pela RLS (resíduo conhecido).
import { supabaseAdminBruto } from "@/integrations/supabase/client.server";

const ISENTAS = new Set(["confirmarTrocaDeSenhaFn", "solicitarRecuperacaoSenhaFn"]);
const cache = new Map<string, { valor: boolean; ate: number }>();
const TTL_MS = 15_000;

export function esquecerMustChange(userId: string): void {
  cache.delete(userId);
}

/** Sub do Bearer sem verificar assinatura: forjar só bloqueia a si mesmo; token inválido cai no requireSupabaseAuth depois. */
export function userIdDoBearer(authHeader: string | null): string | null {
  if (!authHeader?.startsWith("Bearer ")) return null;
  const partes = authHeader.slice(7).split(".");
  if (partes.length !== 3) return null;
  try {
    const payload = JSON.parse(Buffer.from(partes[1]!, "base64url").toString("utf8")) as { sub?: unknown };
    return typeof payload.sub === "string" && payload.sub ? payload.sub : null;
  } catch {
    return null;
  }
}

export async function precisaTrocarSenha(userId: string): Promise<boolean> {
  const agora = Date.now();
  const guardado = cache.get(userId);
  if (guardado && guardado.ate > agora) return guardado.valor;
  const { data, error } = await (supabaseAdminBruto as any).from("profiles").select("must_change_password").eq("id", userId).maybeSingle();
  // Erro de leitura: não bloqueia o sistema inteiro por uma consulta; a UI continua mandando trocar.
  const valor = !error && data?.must_change_password === true;
  cache.set(userId, { valor, ate: agora + TTL_MS });
  return valor;
}

/** Lança se a chamada deve ser barrada. Sem Bearer (função pública) e funções isentas passam. */
export async function exigirSenhaTrocada(authHeader: string | null, nomeDaFuncao: string | undefined): Promise<void> {
  if (nomeDaFuncao && ISENTAS.has(nomeDaFuncao)) return;
  const userId = userIdDoBearer(authHeader);
  if (!userId) return;
  if (await precisaTrocarSenha(userId)) {
    throw new Error("Troque sua senha provisória antes de continuar.");
  }
}
