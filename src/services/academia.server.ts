// Server-only. Descobre a academia do usuário autenticado. NUNCA aceite o id da academia vindo do navegador.
import type { SupabaseClient } from "@supabase/supabase-js";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { ACADEMIA_PADRAO_ID, STATUS_DE_ACADEMIA, type Academia, type StatusDeAcademia } from "@/lib/academia";

// Cliente de serviço frouxo de propósito: as tabelas novas ainda não estão em `types.ts` (gerado).
type Cliente = Pick<SupabaseClient, "from">;

interface LinhaAcademia {
  id: string;
  nome: string;
  slug: string;
  status: string;
  trial_ate: string | null;
}

const paraAcademia = (l: LinhaAcademia): Academia => ({
  id: l.id,
  nome: l.nome,
  slug: l.slug,
  status: (STATUS_DE_ACADEMIA as readonly string[]).includes(l.status) ? (l.status as StatusDeAcademia) : "suspensa",
  trialAte: l.trial_ate,
});

/**
 * Academia do usuário: a mais antiga em que ele é membro (mesma regra de `academia_atual()` no banco).
 * Devolve null se ele não pertence a nenhuma, e o chamador RECUSA (nunca cai na padrão em silêncio).
 */
export async function academiaDoUsuario(userId: string, admin: Cliente = supabaseAdmin as unknown as Cliente): Promise<Academia | null> {
  const { data: vinculo, error } = await admin
    .from("academia_membros")
    .select("academia_id")
    .eq("user_id", userId)
    .order("criado_em", { ascending: true })
    .order("academia_id", { ascending: true })
    .limit(1)
    .maybeSingle();
  if (error || !vinculo) return null;

  const { data: academia, error: erroAcademia } = await admin
    .from("academias")
    .select("id, nome, slug, status, trial_ate")
    .eq("id", (vinculo as { academia_id: string }).academia_id)
    .maybeSingle();
  if (erroAcademia || !academia) return null;
  return paraAcademia(academia as LinhaAcademia);
}

/** Como `academiaDoUsuario`, mas lança quando não há academia (use dentro de server functions autenticadas). */
export async function exigirAcademia(userId: string, admin?: Cliente): Promise<Academia> {
  const academia = await academiaDoUsuario(userId, admin);
  if (!academia) throw new Error("Seu usuário não pertence a nenhuma academia.");
  return academia;
}

export { ACADEMIA_PADRAO_ID };
