import type { SupabaseClient } from "@supabase/supabase-js";
import { brtParts } from "@/lib/brt";

/**
 * Presença lançada à mão pela equipe (botão "Presença de hoje" na ficha e chamada da turma).
 *
 * Regra: só vale para aluno com MATRÍCULA ATIVA (pode estar inadimplente: a presença sai com aviso, como no
 * reconhecimento facial). Aluno sem matrícula, com matrícula pendente de pagamento ou vencida é recusado.
 * A turma é a informada (chamada) ou, na ficha, a turma do horário em que o aluno está matriculado; fora de aula
 * a presença fica avulsa (sem turma). Uma presença por aluno por dia. O dia é o de Brasília.
 *
 * Diferente do facial: não exige perfil facial nem consentimento, e não aplica o limite semanal (decisão da equipe).
 */

export type StatusPresencaManual =
  | "PRESENCA_REGISTRADA"
  | "PRESENCA_COM_PENDENCIA"
  | "ALREADY_PRESENT"
  | "MATRICULA_INATIVA"
  | "ALUNO_NAO_ENCONTRADO"
  | "TURMA_INVALIDA";

export interface ResultadoPresencaManual {
  status: StatusPresencaManual;
  turma: string | null;
}

export interface SaudeFinanceira {
  active_enrollment_id: string | null;
  status_summary: string;
}

export interface DepsPresencaManual {
  supabase: SupabaseClient;
  saude: (studentId: string) => Promise<SaudeFinanceira>;
  agora?: Date;
}

function emMinutos(hora: string | null | undefined): number | null {
  if (!hora) return null;
  const [h, m] = hora.split(":");
  const horas = Number.parseInt(h ?? "", 10);
  if (Number.isNaN(horas)) return null;
  const minutos = Number.parseInt(m ?? "0", 10);
  return horas * 60 + (Number.isNaN(minutos) ? 0 : minutos);
}

type Turma = { id: string; name: string; start_time: string; end_time: string | null };

export async function registrarPresencaManual(
  entrada: { studentId: string; classId?: string | null | undefined; usuarioId: string },
  deps: DepsPresencaManual,
): Promise<ResultadoPresencaManual> {
  const { supabase } = deps;
  const agora = deps.agora ?? new Date();
  const { todayISO, weekday, minutes } = brtParts(agora);
  const resultado = (status: StatusPresencaManual, turma: string | null = null): ResultadoPresencaManual => ({ status, turma });

  const { data: aluno, error: eAluno } = await supabase
    .from("students")
    .select("id")
    .eq("id", entrada.studentId)
    .maybeSingle();
  if (eAluno) throw eAluno;
  if (!aluno) return resultado("ALUNO_NAO_ENCONTRADO");

  const saude = await deps.saude(entrada.studentId);
  if (!saude.active_enrollment_id || saude.status_summary === "blocked" || saude.status_summary === "expired") {
    return resultado("MATRICULA_INATIVA");
  }

  // Turma: a informada, ou a do horário em que o aluno está matriculado (se for uma só).
  let turmaId: string | null = null;
  let turmaNome: string | null = null;
  if (entrada.classId) {
    const { data: turma, error: eTurma } = await supabase
      .from("classes")
      .select("id, name")
      .eq("id", entrada.classId)
      .eq("active", true)
      .maybeSingle();
    if (eTurma) throw eTurma;
    if (!turma) return resultado("TURMA_INVALIDA");
    turmaId = (turma as { id: string }).id;
    turmaNome = (turma as { name: string }).name;
  } else {
    const { data: classes, error: eClasses } = await supabase
      .from("classes")
      .select("id, name, start_time, end_time")
      .eq("active", true)
      .contains("weekdays", [weekday]);
    if (eClasses) throw eClasses;
    const noHorario = ((classes ?? []) as Turma[]).filter((c) => {
      const inicio = emMinutos(c.start_time);
      if (inicio === null) return false;
      const fim = emMinutos(c.end_time) ?? inicio + 60;
      return minutes >= inicio - 30 && minutes <= fim;
    });
    if (noHorario.length > 0) {
      const { data: matriculas, error: eMat } = await supabase
        .from("class_enrollments")
        .select("class_id")
        .eq("student_id", entrada.studentId)
        .eq("active", true)
        .in(
          "class_id",
          noHorario.map((c) => c.id),
        );
      if (eMat) throw eMat;
      const ids = new Set(((matriculas ?? []) as Array<{ class_id: string }>).map((m) => m.class_id));
      const dele = noHorario.filter((c) => ids.has(c.id));
      if (dele.length === 1) {
        turmaId = dele[0]!.id;
        turmaNome = dele[0]!.name;
      }
    }
  }

  const { data: existente, error: eDup } = await supabase
    .from("attendance")
    .select("id")
    .eq("student_id", entrada.studentId)
    .eq("attended_on", todayISO)
    .maybeSingle();
  if (eDup) throw eDup;
  if (existente) return resultado("ALREADY_PRESENT", turmaNome);

  const { error: eIns } = await supabase.from("attendance").insert({
    student_id: entrada.studentId,
    class_id: turmaId,
    attended_on: todayISO,
    attended_at: agora.toISOString(),
    source: "manual",
    created_by: entrada.usuarioId,
  });
  if (eIns) {
    // 23505 = unique_violation: outra requisição gravou no mesmo instante.
    if ((eIns as { code?: string }).code === "23505") return resultado("ALREADY_PRESENT", turmaNome);
    throw eIns;
  }

  return resultado(saude.status_summary === "late" ? "PRESENCA_COM_PENDENCIA" : "PRESENCA_REGISTRADA", turmaNome);
}
