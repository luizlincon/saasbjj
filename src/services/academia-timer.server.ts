// Server-only. Tarefas periódicas (timer de avisos, repasse, lembretes) rodam UMA VEZ POR ACADEMIA, cada uma dentro do
// seu contexto (`comAcademia`), e o erro de uma nunca impede as outras.
import { supabaseAdminBruto } from "@/integrations/supabase/client.server";
import { academiaPodeOperar, STATUS_DE_ACADEMIA, type StatusDeAcademia } from "@/lib/academia";
import { comAcademia } from "@/lib/tenant.server";

export interface AcademiaDoTimer {
  id: string;
  slug: string;
  status: StatusDeAcademia;
  trialAte: string | null;
}

export interface ResultadoPorAcademia {
  slug: string;
  ok: boolean;
  resultado?: unknown;
  erro?: string;
}

/** Academias que ainda podem receber tarefas automáticas (ativa, inadimplente ou em trial dentro do prazo). */
export async function academiasParaProcessar(
  listar: () => Promise<{ id: string; slug: string; status: string; trial_ate: string | null }[]> = async () => {
    const { data, error } = await supabaseAdminBruto.from("academias").select("id, slug, status, trial_ate").order("criada_em");
    // Falha ao listar não pode virar "nenhuma academia": o timer responderia 200 e nada seria processado em silêncio.
    if (error) throw error;
    return (data as { id: string; slug: string; status: string; trial_ate: string | null }[] | null) ?? [];
  },
  agora: Date = new Date(),
): Promise<AcademiaDoTimer[]> {
  const linhas = await listar();
  return linhas
    .map((l) => ({
      id: l.id,
      slug: l.slug,
      status: ((STATUS_DE_ACADEMIA as readonly string[]).includes(l.status) ? l.status : "suspensa") as StatusDeAcademia,
      trialAte: l.trial_ate,
    }))
    .filter((a) => academiaPodeOperar(a, agora));
}

export async function porAcademia(
  tarefa: () => Promise<unknown>,
  academias?: AcademiaDoTimer[],
): Promise<{ academias: ResultadoPorAcademia[] }> {
  const lista = academias ?? (await academiasParaProcessar());
  const saida: ResultadoPorAcademia[] = [];
  for (const a of lista) {
    try {
      saida.push({ slug: a.slug, ok: true, resultado: await comAcademia(a.id, tarefa) });
    } catch (e) {
      console.error(`[timer] erro na academia ${a.slug}:`, e);
      saida.push({ slug: a.slug, ok: false, erro: e instanceof Error ? e.message : "erro" });
    }
  }
  return { academias: saida };
}
