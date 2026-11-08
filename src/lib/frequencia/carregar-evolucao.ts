import type { SupabaseClient } from "@supabase/supabase-js";
import { grupoPorIdade, idadeEmAnos, type Belt } from "@/lib/checkmat";
import { brtParts } from "@/lib/brt";
import { calcularEvolucao, presencasNoAno, type Evolucao } from "./evolucao";

/**
 * Lê no banco os números da evolução de UM aluno e entrega a `calcularEvolucao`. Serve ao servidor (service role,
 * já escopado ao dono) e ao navegador da equipe (RLS). Projetado contra o limite de ~1000 linhas do PostgREST:
 * as presenças desde a última graduação vêm por CONTAGEM (`head`), e as do ano são no máximo 366 linhas
 * (há um registro por aluno por dia: índice único).
 */

export interface AlunoParaEvolucao {
  id: string;
  belt: Belt;
  degree: number;
  /** Fallback do "início" quando o aluno não tem matrícula. */
  created_at: string;
  /** Para separar faixas infantis de adultas; ausente = adulto. */
  birth_date?: string | null;
}

export interface EvolucaoCarregada {
  evolucao: Evolucao;
  presencasNoAno: number;
}

export async function carregarEvolucao(deps: {
  supabase: SupabaseClient;
  aluno: AlunoParaEvolucao;
  hojeISO: string;
}): Promise<EvolucaoCarregada> {
  const { supabase, aluno, hojeISO } = deps;
  const ano = hojeISO.slice(0, 4);

  const [graduacao, matricula, regra] = await Promise.all([
    // O dia em que o aluno recebeu a faixa ATUAL (a graduação mais antiga dessa faixa). `graduations` guarda também
    // os graus: contar "desde a última graduação" zeraria a barra até a próxima FAIXA a cada grau recebido.
    supabase
      .from("graduations")
      .select("graduated_on")
      .eq("student_id", aluno.id)
      .eq("belt", aluno.belt)
      .order("graduated_on", { ascending: true })
      .limit(1)
      .maybeSingle(),
    supabase
      .from("enrollments")
      .select("start_date")
      .eq("student_id", aluno.id)
      .order("start_date", { ascending: true })
      .limit(1)
      .maybeSingle(),
    supabase
      .from("graduation_rules")
      .select("aulas_para_proxima, meses_minimos")
      .eq("belt", aluno.belt)
      .maybeSingle(),
  ]);
  for (const r of [graduacao, matricula, regra]) if (r.error) throw r.error;

  const ultimaGraduacaoISO: string | null = graduacao.data?.graduated_on ?? null;
  const inicioISO: string =
    matricula.data?.start_date ?? brtParts(new Date(aluno.created_at)).todayISO;

  // Só os dias DEPOIS da graduação: o treino do próprio dia da faixa é anterior a ela.
  let desde = supabase
    .from("attendance")
    .select("id", { count: "exact", head: true })
    .eq("student_id", aluno.id);
  if (ultimaGraduacaoISO) desde = desde.gt("attended_on", ultimaGraduacaoISO);

  const [contagem, doAno] = await Promise.all([
    desde,
    supabase
      .from("attendance")
      .select("attended_on")
      .eq("student_id", aluno.id)
      .gte("attended_on", `${ano}-01-01`)
      .lte("attended_on", `${ano}-12-31`),
  ]);
  if (contagem.error) throw contagem.error;
  if (doAno.error) throw doAno.error;

  const evolucao = calcularEvolucao({
    belt: aluno.belt,
    degree: aluno.degree,
    inicioISO,
    ultimaGraduacaoISO,
    presencasDesdeUltima: contagem.count ?? 0,
    regra: regra.data
      ? {
          aulas_para_proxima: regra.data.aulas_para_proxima,
          meses_minimos: regra.data.meses_minimos,
        }
      : null,
    hojeISO,
    infantil: grupoPorIdade(idadeEmAnos(aluno.birth_date, hojeISO)) === "infantil",
  });

  return {
    evolucao,
    presencasNoAno: presencasNoAno(
      (doAno.data ?? []).map((a: { attended_on: string }) => a.attended_on),
      hojeISO,
    ),
  };
}
