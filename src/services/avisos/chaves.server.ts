import type { SupabaseClient } from "@supabase/supabase-js";
import { estadoDasChaves, ehChaveDeAviso, TODAS_AS_CHAVES, type ChaveDeAviso } from "@/lib/avisos/chaves";

type Linha = Record<string, any>;

/** Erro de "tabela não existe" (migration ainda não aplicada): PostgREST (PGRST205) ou Postgres (42P01). */
const tabelaAusente = (e: { code?: string } | null | undefined) => e?.code === "PGRST205" || e?.code === "42P01";

/**
 * Estado de todas as chaves. Sem a tabela (migration pendente) = tudo ligado, como era antes. Qualquer OUTRO erro propaga: quem chama
 * decide (o envio prefere não enviar do que enviar sem saber se a chave está desligada).
 */
export async function lerChaves(supabase: SupabaseClient): Promise<Record<ChaveDeAviso, boolean>> {
  const { data, error } = await supabase.from("avisos_chaves").select("chave, ligado");
  if (error) {
    if (tabelaAusente(error)) return estadoDasChaves([]);
    throw error;
  }
  return estadoDasChaves(((data ?? []) as Linha[]).map((l) => ({ chave: String(l["chave"]), ligado: l["ligado"] !== false })));
}

/** Tipos de aviso hoje DESLIGADOS (só os que existem na fila de envio). */
export async function tiposDesligados(supabase: SupabaseClient): Promise<string[]> {
  const estado = await lerChaves(supabase);
  return TODAS_AS_CHAVES.filter((c) => !estado[c]);
}

/** Uma chave só. Erro ao ler = desligada (nunca avisar o dono sem saber se está permitido). */
export async function chaveLigada(supabase: SupabaseClient, chave: ChaveDeAviso): Promise<boolean> {
  try {
    return (await lerChaves(supabase))[chave];
  } catch (erro) {
    console.error(`[avisos] não consegui ler a chave ${chave}; aviso não enviado:`, erro);
    return false;
  }
}

/** Liga/desliga uma ou várias chaves de uma vez. Só chaves conhecidas. */
export async function definirChaves(supabase: SupabaseClient, chaves: string[], ligado: boolean, userId: string | null, agora = new Date()): Promise<void> {
  const validas = [...new Set(chaves)].filter(ehChaveDeAviso);
  if (validas.length === 0) throw new Error("Nenhuma chave válida.");
  const { error } = await supabase
    .from("avisos_chaves")
    .upsert(validas.map((chave) => ({ chave, ligado, updated_at: agora.toISOString(), updated_by: userId })), { onConflict: "academia_id,chave" });
  if (error) throw error;
}

/** Aviso ao dono sujeito à chave: devolve `null` (nada é enviado) quando a chave está desligada. */
export function avisoDoDonoComChave<T extends (texto: string, chave: string) => Promise<void>>(supabase: SupabaseClient, chave: ChaveDeAviso, avisar: T | null): ((texto: string, idem: string) => Promise<void>) | null {
  if (!avisar) return null;
  return async (texto, idem) => {
    if (!(await chaveLigada(supabase, chave))) return;
    await avisar(texto, idem);
  };
}
