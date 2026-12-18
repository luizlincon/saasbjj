import type { SupabaseClient } from "@supabase/supabase-js";
import { exigirPermissao } from "@/services/permissoes.server";
import { gerarTokenTerminal } from "@/lib/facial-auth.server";
import { exigirAcademiaDoContexto } from "@/lib/tenant.server";

/** Terminal único da v1 (spec §10). O `terminal_id` vai dentro do token assinado. */
export const TERMINAL_ID = "terminal-01";
const VALIDADE_SEG = 43200; // 12 h

type Ctx = { supabase: SupabaseClient; userId: string };

/**
 * Emite o token que a página `/terminal` apresenta ao serviço de reconhecimento. Só quem tem papel de
 * recepção/administração recebe: o token é a única credencial que o navegador carrega.
 */
export async function emitirTokenTerminalInternal(
  ctx: Ctx,
  opts: { agoraSeg?: number; segredo?: string | undefined; academiaId?: string } = {},
): Promise<{ token: string; expiraEm: number }> {
  await exigirPermissao(ctx.supabase as never, "terminal", "Sem permissão para operar o terminal");

  const segredo = "segredo" in opts ? opts.segredo : process.env["FACIAL_TERMINAL_SECRET"];
  if (!segredo) throw new Error("Segredo do terminal não configurado no servidor");

  const agora = opts.agoraSeg ?? Math.floor(Date.now() / 1000);
  return {
    // A academia é a do usuário logado (nunca do navegador) e vai dentro do token assinado.
    token: gerarTokenTerminal(segredo, opts.academiaId ?? exigirAcademiaDoContexto("terminal"), TERMINAL_ID, agora, VALIDADE_SEG),
    expiraEm: agora + VALIDADE_SEG,
  };
}
