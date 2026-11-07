import type { SupabaseClient } from "@supabase/supabase-js";
import { brtParts } from "@/lib/brt";
import {
  DIAS_DE_AUSENCIA,
  DIAS_MAXIMOS_DE_AUSENCIA,
  dataMenosDias,
  dentroDaJanelaDeAusencia,
  diasEntre,
} from "@/lib/frequencia/ausencia";
import { enfileirarAvisoAoAluno } from "./enfileirar.server";

/**
 * Avisa o aluno (ou os responsáveis, se menor) que passou MAIS de 7 dias sem treinar. Terceira fase da varredura
 * de 15 min. Regras:
 *  - aluno `ativo`/`inadimplente` com matrícula `ativa`, sem suspensão em vigor;
 *  - última presença há mais de 7 dias de calendário (Brasília); sem nenhuma presença, vale o início da matrícula
 *    (só se ela tem mais de 7 dias);
 *  - só até 60 dias de ausência (`DIAS_MAXIMOS_DE_AUSENCIA`): além disso a pessoa provavelmente saiu;
 *  - um aviso por EPISÓDIO: a chave do evento carrega a data da última presença (ou do início), então rodar de novo
 *    no mesmo episódio não duplica, e uma nova ausência depois de novo treino gera novo aviso;
 *  - só roda das 08:00 às 09:00 de Brasília (a varredura é a cada 15 min; é idempotente).
 *
 * Projetado contra o limite de ~1000 linhas do PostgREST: matrículas, suspensões e presenças dos últimos 7 dias
 * vêm em páginas (`range`); a data da última presença só é buscada para quem já é candidato a ausente.
 */

export interface GerarAvisosAusenciaDeps {
  supabase: SupabaseClient;
  agora?: Date | undefined;
}

const PAGINA = 1000;
const LOTE_ULTIMA_PRESENCA = 10;
const MAXIMO_NOVOS_POR_EXECUCAO = 10;
const STATUS_AVISAVEIS = ["ativo", "inadimplente"];

interface Matricula {
  student_id: string;
  start_date: string;
  students: { id: string; status: string } | null;
}

async function lerPaginado<T>(
  consulta: (de: number, ate: number) => PromiseLike<{ data: T[] | null; error: unknown }>,
): Promise<T[]> {
  const todas: T[] = [];
  for (let de = 0; ; de += PAGINA) {
    const { data, error } = await consulta(de, de + PAGINA - 1);
    if (error) throw error;
    const pagina = data ?? [];
    todas.push(...pagina);
    if (pagina.length < PAGINA) return todas;
  }
}

export async function gerarAvisosAusencia(
  deps: GerarAvisosAusenciaDeps,
): Promise<{ criados: number }> {
  const { supabase } = deps;
  const agora = deps.agora ?? new Date();
  if (!dentroDaJanelaDeAusencia(agora)) return { criados: 0 };

  const { todayISO: hoje } = brtParts(agora);
  const limite = dataMenosDias(hoje, DIAS_DE_AUSENCIA);

  // 1. Candidatos: matrícula ativa de aluno ativo/inadimplente (o início mais antigo, se houver mais de uma).
  const matriculas = await lerPaginado<Matricula>(
    (de, ate) =>
      supabase
        .from("enrollments")
        .select("student_id, start_date, students!inner(id, status)")
        .eq("status", "ativa")
        .in("students.status", STATUS_AVISAVEIS)
        .order("id")
        .range(de, ate) as unknown as PromiseLike<{ data: Matricula[] | null; error: unknown }>,
  );
  const inicioPorAluno = new Map<string, string>();
  for (const m of matriculas) {
    if (!m.students || !STATUS_AVISAVEIS.includes(m.students.status)) continue;
    const atual = inicioPorAluno.get(m.student_id);
    if (!atual || m.start_date < atual) inicioPorAluno.set(m.student_id, m.start_date);
  }
  if (inicioPorAluno.size === 0) return { criados: 0 };

  // 2. Quem está de fora: suspensão em vigor e quem treinou nos últimos 7 dias.
  const suspensas = await lerPaginado<{ student_id: string }>(
    (de, ate) =>
      supabase
        .from("suspensions")
        .select("student_id")
        .lte("start_date", hoje)
        .or(`return_date.is.null,return_date.gte.${hoje}`)
        .order("id")
        .range(de, ate) as unknown as PromiseLike<{
        data: { student_id: string }[] | null;
        error: unknown;
      }>,
  );
  const recentes = await lerPaginado<{ student_id: string }>(
    (de, ate) =>
      supabase
        .from("attendance")
        .select("student_id")
        .gte("attended_on", limite)
        .order("attended_on")
        .order("student_id")
        .range(de, ate) as unknown as PromiseLike<{
        data: { student_id: string }[] | null;
        error: unknown;
      }>,
  );
  // Recesso, feriado prolongado ou biometria fora do ar: se NINGUÉM treinou na semana, "já faz 8 dias" para todos os
  // alunos seria um aviso falso. Sem presença nenhuma no período, não avisa ninguém (nem consulta o resto).
  if (recentes.length === 0) return { criados: 0 };

  const isentos = new Set([...suspensas, ...recentes].map((r) => r.student_id));
  const ausentes = [...inicioPorAluno].filter(([id]) => !isentos.has(id));

  // 3. Data da última presença só dos ausentes (um registro por aluno), em lotes pequenos.
  const episodios: Array<{ studentId: string; desde: string; dias: number }> = [];
  for (let i = 0; i < ausentes.length; i += LOTE_ULTIMA_PRESENCA) {
    const lote = ausentes.slice(i, i + LOTE_ULTIMA_PRESENCA);
    const ultimas = await Promise.all(
      lote.map(async ([studentId]) => {
        const { data, error } = await supabase
          .from("attendance")
          .select("attended_on")
          .eq("student_id", studentId)
          .order("attended_on", { ascending: false })
          .limit(1)
          .maybeSingle();
        if (error) throw error;
        return (data?.attended_on as string | undefined) ?? null;
      }),
    );
    lote.forEach(([studentId, inicio], j) => {
      const desde = ultimas[j] ?? inicio;
      const dias = diasEntre(desde, hoje);
      if (dias > DIAS_DE_AUSENCIA && dias <= DIAS_MAXIMOS_DE_AUSENCIA) {
        episodios.push({ studentId, desde, dias });
      }
    });
  }

  // 4. Um aviso por episódio. Falha de um aluno não impede os demais, mas é reportada no fim.
  let criados = 0;
  let falhas = 0;
  // Quem se ausentou há menos tempo vai primeiro. No lançamento, todo aluno ausente de 8 a 60 dias seria avisado de uma
  // vez: cada execução cria no máximo `MAXIMO_NOVOS_POR_EXECUCAO` avisos novos (a janela de 1 h tem 4 execuções, até 40
  // por dia) e o resto segue nos dias seguintes (a chave de episódio garante que ninguém recebe duas vezes).
  episodios.sort((a, b) => a.dias - b.dias);
  let novos = 0;
  for (const e of episodios) {
    if (novos >= MAXIMO_NOVOS_POR_EXECUCAO) break;
    try {
      const r = await enfileirarAvisoAoAluno({
        supabase,
        studentId: e.studentId,
        tipo: "ausencia",
        evento: `${e.studentId}:${e.desde}`,
        variaveis: { dias: String(e.dias) },
        agora,
      });
      criados += r.criados;
      if (r.criados > 0) novos += 1;
    } catch (erro) {
      falhas += 1;
      console.error(`[avisos] ausência: falha ao avisar o aluno ${e.studentId}:`, erro);
    }
  }
  if (falhas > 0) {
    throw new Error(
      `ausência: ${falhas} de ${episodios.length} aluno(s) sem aviso (${criados} criado(s))`,
    );
  }
  return { criados };
}
