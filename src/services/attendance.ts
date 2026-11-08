import { supabase } from "@/integrations/supabase/client";
import { hojeISO } from "@/lib/format";
import { registrarPresencaManualFn } from "@/services/presenca-manual.functions";

export interface ResultadoMarcacao {
  /** true quando a presença foi criada agora; false quando o aluno já tinha presença no dia. */
  criada: boolean;
  /** A presença foi lançada, mas o aluno tem pendência financeira (a equipe vê o aviso, sem valores). */
  pendencia: boolean;
  turma: string | null;
}

/**
 * Presença lançada à mão. A regra mora no servidor (`presenca-manual.server.ts`): exige matrícula ativa, uma por dia,
 * dia de Brasília. Recusas viram erro com mensagem para a tela. Idempotente: repetir não quebra nada.
 */
export async function markAttendance(params: { studentId: string; classId?: string | null }): Promise<ResultadoMarcacao> {
  const r = await registrarPresencaManualFn({ data: { studentId: params.studentId, classId: params.classId ?? null } });
  switch (r.status) {
    case "PRESENCA_REGISTRADA":
      return { criada: true, pendencia: false, turma: r.turma };
    case "PRESENCA_COM_PENDENCIA":
      return { criada: true, pendencia: true, turma: r.turma };
    case "ALREADY_PRESENT":
      return { criada: false, pendencia: false, turma: r.turma };
    case "MATRICULA_INATIVA":
      throw new Error("Este aluno não tem matrícula ativa. Regularize a matrícula antes de lançar presença.");
    case "TURMA_INVALIDA":
      throw new Error("Turma inválida ou desativada.");
    case "ALUNO_NAO_ENCONTRADO":
      throw new Error("Aluno não encontrado.");
  }
}

export async function attendanceOfDay(studentIds: string[], date = hojeISO()) {
  if (!studentIds.length) return new Set<string>();
  const { data, error } = await supabase
    .from("attendance")
    .select("student_id")
    .eq("attended_on", date)
    .in("student_id", studentIds);
  if (error) throw error;
  return new Set((data ?? []).map((r) => r.student_id));
}
