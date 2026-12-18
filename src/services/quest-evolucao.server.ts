import type { SupabaseClient } from "@supabase/supabase-js";
import { tabelaAusente } from "@/lib/checkmat-quest";
import { metaValida } from "@/lib/quest-evolucao";
import { alunosDoUsuario } from "./frequencia.server";

/**
 * Meta individual de treinos do FlowFight Quest (Fase 8). O cliente é o de serviço: o escopo ao aluno é feito aqui (`alunosDoUsuario`).
 * A meta é só para ACOMPANHAR: ela não dá ponto e não entra em nenhuma conta do ranking.
 */

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Linha = Record<string, any>;

/** A meta escolhida pelo aluno; `disponivel: false` enquanto a migration ainda não foi aplicada (o campo some da tela). */
export async function metaDoAluno(
  supabase: SupabaseClient,
  studentId: string,
): Promise<{ meta: number | null; disponivel: boolean }> {
  const r = await supabase
    .from("quest_metas")
    .select("treinos_por_mes")
    .eq("student_id", studentId)
    .maybeSingle();
  if (r.error) {
    if (tabelaAusente(r.error)) return { meta: null, disponivel: false };
    throw r.error;
  }
  return {
    meta: metaValida(r.data ? Number((r.data as Linha)["treinos_por_mes"]) : null),
    disponivel: true,
  };
}

/** O aluno (ou o responsável por ele) escolhe quantos treinos por mês quer fazer. Só de um aluno do próprio usuário ou dependente dele. */
export async function definirMetaDoUsuario(deps: {
  supabase: SupabaseClient;
  userId: string;
  studentId: string;
  treinosPorMes: number;
}): Promise<{ meta: number }> {
  const meta = metaValida(deps.treinosPorMes);
  if (meta === null)
    throw new Error("A meta precisa ser um número inteiro de 1 a 31 treinos por mês.");
  const alunos = await alunosDoUsuario({ supabase: deps.supabase, userId: deps.userId });
  if (!alunos.some((a) => a.id === deps.studentId)) throw new Error("Aluno não encontrado.");
  const g = await deps.supabase.from("quest_metas").upsert(
    {
      student_id: deps.studentId,
      treinos_por_mes: meta,
      atualizado_por: deps.userId,
      atualizado_em: new Date().toISOString(),
    },
    { onConflict: "student_id" },
  );
  if (g.error) throw g.error;
  return { meta };
}
