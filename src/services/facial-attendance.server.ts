import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { brtParts } from "@/lib/brt";
import { alunoPodeMarcarPresenca } from "@/lib/aluno-status";

/**
 * Regra de presença por reconhecimento facial. Única fonte de verdade: chamada pela rota
 * `/api/public/facial-match` (VPS) e, até a troca do terminal, pela server function antiga.
 *
 * Ordem das checagens (mantida da versão original): aluno → saúde financeira → perfil facial →
 * consentimento → turma/horário → limite semanal → duplicidade do dia → gravação.
 *
 * `origem: "geo"` (check-in pelo celular, ver `checkin-geo.server.ts`) usa EXATAMENTE a mesma regra, menos o que
 * é próprio da biometria: não exige perfil facial nem consentimento, não grava `facial_events` e marca
 * `attendance.source = 'geo'`. A distância/precisão do GPS é validada antes, por quem chama.
 */

export type StatusPresenca =
  | "PRESENCA_REGISTRADA"
  /** Presença registrada normalmente, mas o aluno tem pendência financeira: terminal pede "procure um professor". */
  | "PRESENCA_COM_PENDENCIA"
  | "ALREADY_PRESENT"
  | "FORA_DO_HORARIO"
  | "ACESSO_BLOQUEADO"
  | "WEEKLY_LIMIT_REACHED"
  | "AMBIGUOUS_CLASS"
  | "SEM_CONSENTIMENTO_VALIDO"
  | "PERFIL_INVALIDO"
  | "MATRICULA_INATIVA"
  /** A turma da hora tem alunos vinculados e este aluno não é um deles (o terminal mostra o texto genérico "procure a recepção"). */
  | "NAO_MATRICULADO_NA_TURMA"
  | "ALUNO_NAO_ENCONTRADO";

export interface ResultadoPresenca {
  status: StatusPresenca;
  primeiroNome: string | null;
  turma: string | null;
  /** Uso interno (aviso aos professores): a rota `/api/public/facial-match` não o devolve à VPS. */
  turmaId: string | null;
}

export interface EntradaPresenca {
  studentId: string;
  /** Obrigatória na prática para `facial`; só a origem `geo` dispensa (não há reconhecimento). */
  similarity?: number | undefined;
  /** Padrão `facial`. */
  origem?: "facial" | "geo" | undefined;
  terminalId?: string | undefined;
  /** Instante do reconhecimento. Em reenvio da fila da VPS vale o momento original, não o do reenvio. */
  now?: Date | undefined;
}

/** "HH:MM" ou "HH:MM:SS" → minutos desde 00:00; `null` se vazio ou inválido. */
function emMinutos(hora: string | null | undefined): number | null {
  if (!hora) return null;
  const [h, m] = hora.split(":");
  const horas = Number.parseInt(h ?? "", 10);
  if (Number.isNaN(horas)) return null;
  const minutos = Number.parseInt(m ?? "0", 10);
  return horas * 60 + (Number.isNaN(minutos) ? 0 : minutos);
}

/** Status do aluno que podem marcar presença (o mesmo conjunto que o terminal reconhece). */


export async function registrarPresencaFacial(entrada: EntradaPresenca): Promise<ResultadoPresenca> {
  const supabase = supabaseAdmin;
  const now = entrada.now ?? new Date();
  const { todayISO, weekday, mondayISO, minutes } = brtParts(now);
  const terminal = entrada.terminalId || "terminal-01";
  const origem = entrada.origem ?? "facial";
  const ehFacial = origem === "facial";

  let primeiroNome: string | null = null;
  let turma: string | null = null;
  let turmaId: string | null = null;
  const resultado = (status: StatusPresenca): ResultadoPresenca => ({
    status,
    primeiroNome,
    turma,
    turmaId,
  });

  // 1. Aluno e perfil
  const { data: student, error: studentErr } = await supabase
    .from("students")
    .select("id, full_name, status, facial_profiles(active)")
    .eq("id", entrada.studentId)
    .single();
  if (studentErr || !student) return resultado("ALUNO_NAO_ENCONTRADO");
  primeiroNome = (student.full_name ?? "").trim().split(/\s+/)[0] || null;
  // Regra única de `students.status` (ver lib/aluno-status.ts): ativo e inadimplente passam (inadimplente com a pendência avisada);
  // suspenso, inativo e cancelado não marcam presença, mesmo que a matrícula ainda conste como ativa.
  if (!alunoPodeMarcarPresenca(student.status)) return resultado("ACESSO_BLOQUEADO");

  // 2. Saúde financeira via motor central
  const { getStudentFinancialHealth } = await import("@/services/financial-motor.server");
  const health = await getStudentFinancialHealth(entrada.studentId, now);
  if (!health.can_use_biometrics) return resultado("ACESSO_BLOQUEADO");

  if (ehFacial) {
    // `student_id` é único em facial_profiles: a API devolve UM objeto (não uma lista). Aceita os dois formatos.
    const perfilBruto = student.facial_profiles as unknown as { active: boolean } | Array<{ active: boolean }> | null;
    const perfil = Array.isArray(perfilBruto) ? perfilBruto[0] : perfilBruto;
    if (!perfil?.active) return resultado("PERFIL_INVALIDO");

    // 3. Consentimento real (facial_consents)
    const { data: consent, error: consentErr } = await supabase
      .from("facial_consents")
      .select("consent_given")
      .eq("student_id", entrada.studentId)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    if (consentErr || !consent?.consent_given) return resultado("SEM_CONSENTIMENTO_VALIDO");
  }

  // 4. Turma e horário (janela: 30 min antes do início até o fim)
  const { data: classes, error: classErr } = await supabase
    .from("classes")
    .select("id, name, start_time, end_time")
    .eq("active", true)
    .contains("weekdays", [weekday]);
  if (classErr) throw classErr;

  const ativas = (classes ?? []).filter((c) => {
    const inicio = emMinutos(c.start_time);
    if (inicio === null) return false;
    const fim = emMinutos(c.end_time) ?? inicio + 60;
    return minutes >= inicio - 30 && minutes <= fim;
  });

  if (ativas.length === 0) {
    if (ehFacial) {
      await supabase.from("facial_events").insert({
        student_id: entrada.studentId,
        recognized: true,
        confidence: entrada.similarity ?? null,
        device_label: terminal,
      });
    }
    return resultado("FORA_DO_HORARIO");
  }
  let candidatas = ativas;
  if (ativas.length > 1) {
    // Duas turmas na janela (ex.: Kids terminando e Adulto começando): fica a turma em que o aluno está matriculado.
    const { data: minhas, error: eMinhas } = await supabase
      .from("class_enrollments")
      .select("class_id")
      .eq("student_id", entrada.studentId)
      .eq("active", true)
      .in("class_id", ativas.map((c) => c.id));
    if (eMinhas) throw eMinhas;
    const ids = new Set(((minhas ?? []) as Array<{ class_id: string }>).map((m) => m.class_id));
    candidatas = ativas.filter((c) => ids.has(c.id));
  }
  if (ativas.length === 1) {
    // Turma única na janela: se a turma tem alunos vinculados (class_enrollments ativos), só eles marcam presença.
    // Turma SEM ninguém vinculado continua aberta (comportamento anterior: qualquer aluno regular pode marcar).
    const { data: vinculos, error: eVinc } = await supabase
      .from("class_enrollments")
      .select("student_id")
      .eq("class_id", ativas[0]!.id)
      .eq("active", true);
    if (eVinc) throw eVinc;
    const vinculados = (vinculos ?? []) as Array<{ student_id: string }>;
    if (vinculados.length > 0 && !vinculados.some((v) => v.student_id === entrada.studentId)) {
      return resultado("NAO_MATRICULADO_NA_TURMA");
    }
  }
  if (candidatas.length !== 1) return resultado("AMBIGUOUS_CLASS");
  const alvo = candidatas[0]!;
  turma = alvo.name;
  turmaId = alvo.id;

  // 5. Limite semanal (a unidade de consumo é o DIA)
  if (!health.active_enrollment_id) return resultado("MATRICULA_INATIVA");
  const { data: matricula } = await supabase
    .from("enrollments")
    .select("plan:plans(weekly_frequency, unlimited)")
    .eq("id", health.active_enrollment_id)
    .single();
  if (!matricula) return resultado("MATRICULA_INATIVA");

  const plano = matricula.plan as unknown as { weekly_frequency: number | null; unlimited: boolean } | null;
  // Sem limite: plano ilimitado, ou frequência semanal nula/0 (dado ausente não pode virar "0 treinos por semana").
  const limiteSemanal = plano?.weekly_frequency ?? 0;
  if (plano && !plano.unlimited && limiteSemanal > 0) {
    const { data: semana, error: semanaErr } = await supabase
      .from("attendance")
      .select("attended_on")
      .eq("student_id", entrada.studentId)
      .gte("attended_on", mondayISO)
      .lte("attended_on", todayISO);
    if (semanaErr) throw semanaErr;

    const dias = new Set((semana ?? []).map((a) => a.attended_on));
    if (!dias.has(todayISO) && dias.size >= limiteSemanal) {
      return resultado("WEEKLY_LIMIT_REACHED");
    }
  }

  // 6. Duplicidade no dia (também protegida por UNIQUE(student_id, attended_on))
  const { data: existente } = await supabase
    .from("attendance")
    .select("id")
    .eq("student_id", entrada.studentId)
    .eq("attended_on", todayISO)
    .maybeSingle();
  if (existente) return resultado("ALREADY_PRESENT");

  // 7. Registrar
  const { error: insertErr } = await supabase.from("attendance").insert({
    student_id: entrada.studentId,
    class_id: alvo.id,
    attended_on: todayISO,
    attended_at: now.toISOString(),
    source: origem,
  });
  if (insertErr) {
    // 23505 = unique_violation: outra requisição gravou no mesmo instante.
    if (insertErr.code === "23505") return resultado("ALREADY_PRESENT");
    throw insertErr;
  }

  if (ehFacial) {
    await supabase.from("facial_events").insert({
      student_id: entrada.studentId,
      recognized: true,
      confidence: entrada.similarity ?? null,
      device_label: terminal,
    });
  }

  // Aluno em atraso treina normalmente (decisão do Luis); só o aviso muda.
  return resultado(
    health.status_summary === "late" ? "PRESENCA_COM_PENDENCIA" : "PRESENCA_REGISTRADA",
  );
}
