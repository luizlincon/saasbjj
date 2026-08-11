import { supabase } from "@/integrations/supabase/client";
import { toISODate } from "@/lib/format";

/**
 * Uma presença por aluno por dia. Idempotente: repetir não quebra nada.
 * Retorna true quando a presença foi criada agora, false quando já existia.
 */
export async function markAttendance(params: {
  studentId: string;
  classId?: string | null;
  date?: string;
}): Promise<boolean> {
  const attended_on = params.date ?? toISODate(new Date());
  const { data, error } = await supabase
    .from("attendance")
    .upsert(
      {
        student_id: params.studentId,
        class_id: params.classId ?? null,
        attended_on,
        source: "manual" as const,
      },
      { onConflict: "student_id,attended_on", ignoreDuplicates: true },
    )
    .select("id");
  if (error) throw error;
  return (data ?? []).length > 0;
}

export async function attendanceOfDay(studentIds: string[], date = toISODate(new Date())) {
  if (!studentIds.length) return new Set<string>();
  const { data, error } = await supabase
    .from("attendance")
    .select("student_id")
    .eq("attended_on", date)
    .in("student_id", studentIds);
  if (error) throw error;
  return new Set((data ?? []).map((r) => r.student_id));
}
