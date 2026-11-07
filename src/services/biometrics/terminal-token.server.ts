import type { SupabaseClient } from "@supabase/supabase-js";
import { gerarTokenTerminal } from "@/lib/facial-auth.server";

/** Terminal único da v1 (spec §10). O `terminal_id` vai dentro do token assinado. */
export const TERMINAL_ID = "terminal-01";
const VALIDADE_SEG = 43200; // 12 h
const PAPEIS_DO_TERMINAL = ["admin", "admin_master", "teacher"];

type Ctx = { supabase: SupabaseClient; userId: string };

/**
 * Emite o token que a página `/terminal` apresenta ao serviço de reconhecimento. Só quem tem papel de
 * recepção/administração recebe: o token é a única credencial que o navegador carrega.
 */
export async function emitirTokenTerminalInternal(
  ctx: Ctx,
  opts: { agoraSeg?: number; segredo?: string | undefined } = {},
): Promise<{ token: string; expiraEm: number }> {
  const { data: papel } = await ctx.supabase
    .from("user_roles")
    .select("role")
    .eq("user_id", ctx.userId)
    .in("role", PAPEIS_DO_TERMINAL)
    .limit(1)
    .maybeSingle();
  if (!papel) throw new Error("Sem permissão para operar o terminal");

  const segredo = "segredo" in opts ? opts.segredo : process.env["FACIAL_TERMINAL_SECRET"];
  if (!segredo) throw new Error("Segredo do terminal não configurado no servidor");

  const agora = opts.agoraSeg ?? Math.floor(Date.now() / 1000);
  return {
    token: gerarTokenTerminal(segredo, TERMINAL_ID, agora, VALIDADE_SEG),
    expiraEm: agora + VALIDADE_SEG,
  };
}
