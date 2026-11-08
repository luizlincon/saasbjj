import type { SupabaseClient } from "@supabase/supabase-js";
import { brtParts } from "@/lib/brt";

/**
 * Quem está matriculado na(s) turma(s) da hora. O terminal entrega essa lista ao serviço de reconhecimento
 * (`PUT /v1/contexto`), que dá um pequeno bônus de similaridade a esses alunos no desempate: entre duas crianças
 * parecidas, vence a que está na turma. O bônus nunca aprova ninguém sozinho (o limiar vale sobre a similaridade real).
 *
 * A janela da turma é a mesma da regra de presença (`facial-attendance.server.ts`): de 30 min antes do início até o fim.
 */

const PAPEIS_DO_TERMINAL = ["admin", "admin_master", "teacher"];
const STATUS_RECONHECIVEIS = ["ativo", "inadimplente"];

type Ctx = { supabase: SupabaseClient; userId: string };

function emMinutos(hora: string | null | undefined): number | null {
  if (!hora) return null;
  const [h, m] = hora.split(":");
  const horas = Number(h);
  const minutos = Number(m ?? 0);
  return Number.isFinite(horas) && Number.isFinite(minutos) ? horas * 60 + minutos : null;
}

export async function alunosDaTurmaAgoraInternal(
  ctx: Ctx,
  admin: SupabaseClient,
  agora: Date = new Date(),
): Promise<{ alunos: string[]; turmas: number }> {
  const { data: papel } = await ctx.supabase
    .from("user_roles")
    .select("role")
    .eq("user_id", ctx.userId)
    .in("role", PAPEIS_DO_TERMINAL)
    .limit(1)
    .maybeSingle();
  if (!papel) throw new Error("Sem permissão para operar o terminal");

  const { weekday, minutes } = brtParts(agora);
  const { data: classes, error: eClasses } = await admin
    .from("classes")
    .select("id, start_time, end_time")
    .eq("active", true)
    .contains("weekdays", [weekday]);
  if (eClasses) throw eClasses;

  const turmas = ((classes ?? []) as Array<{ id: string; start_time: string; end_time: string | null }>).filter((c) => {
    const inicio = emMinutos(c.start_time);
    if (inicio === null) return false;
    const fim = emMinutos(c.end_time) ?? inicio + 60;
    return minutes >= inicio - 30 && minutes <= fim;
  });
  if (turmas.length === 0) return { alunos: [], turmas: 0 };

  const { data: matriculas, error: eMat } = await admin
    .from("class_enrollments")
    .select("student_id, students!inner(status)")
    .in(
      "class_id",
      turmas.map((t) => t.id),
    )
    .eq("active", true)
    .in("students.status", STATUS_RECONHECIVEIS);
  if (eMat) throw eMat;

  const alunos = [...new Set(((matriculas ?? []) as Array<{ student_id: string }>).map((m) => m.student_id))];
  return { alunos, turmas: turmas.length };
}
