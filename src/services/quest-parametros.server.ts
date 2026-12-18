import { academiaDoContexto } from "@/lib/tenant.server";
import type { SupabaseClient } from "@supabase/supabase-js";
import { tabelaAusente } from "@/lib/checkmat-quest";
import {
  normalizarParametros,
  PARAMETROS_PADRAO,
  type ParametrosDoQuest,
} from "@/lib/quest-parametros";

/**
 * Lê os parâmetros centrais do FlowFight Quest (`quest_parametros`, uma linha editada pela administração). O cliente é o de serviço.
 * NUNCA derruba o jogo: tabela ausente (migration pendente), linha vazia, valor inválido ou erro do banco devolvem os padrões de sempre
 * (10 GÁS por presença, ciclo de 4 meses, temporada de 4 meses). O resultado fica 60 s em memória: uma mudança da administração chega
 * ao jogo em até um minuto.
 */

const CACHE_MS = 60_000;
const guardados = new Map<string, { ate: number; valor: ParametrosDoQuest }>(); // por academia

export async function lerParametros(
  supabase: SupabaseClient,
  opcoes: { semCache?: boolean } = {},
): Promise<ParametrosDoQuest> {
  // Cache POR ACADEMIA (a configuração é de cada uma).
  const academia = academiaDoContexto() ?? "";
  const guardado = guardados.get(academia);
  if (!opcoes.semCache && guardado && guardado.ate > Date.now()) return guardado.valor;
  const r = await supabase.from("quest_parametros").select("*").maybeSingle();
  if (r.error) {
    if (!tabelaAusente(r.error))
      console.error("[quest] não leu os parâmetros, usando os padrões:", r.error);
    return { ...PARAMETROS_PADRAO };
  }
  const valor = normalizarParametros((r.data ?? null) as Record<string, unknown> | null);
  if (!opcoes.semCache) guardados.set(academia, { ate: Date.now() + CACHE_MS, valor });
  return valor;
}

/** Esquece o que está em memória (usado depois de uma mudança, e nos testes). */
export function limparCacheDosParametros(): void {
  guardados.clear();
}
