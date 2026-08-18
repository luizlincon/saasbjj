import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { toISODate } from "@/lib/format";

/**
 * Busca perfis faciais elegíveis para o terminal.
 */
export const getEligibleFacialProfiles = createServerFn({ method: "GET" })
  .handler(async () => {
    const supabase = supabaseAdmin;
    const { data, error } = await supabase
      .from("facial_profiles")
      .select(`
        id,
        descriptor,
        student:student_id (
          id,
          full_name,
          status
        )
      `)
      .eq("active", true)
      .eq("consent_given", true);

    if (error) throw new Error("Falha ao carregar perfis.");
    return (data || [])
      .filter((p: any) => p.student)
      .map((p: any) => ({
        studentId: p.student.id,
        firstName: p.student.full_name.split(" ")[0],
        status: p.student.status,
        descriptor: p.descriptor,
      }));
  });

/**
 * Registra uma tentativa de reconhecimento (Log técnico).
 */
export const logFacialAttempt = createServerFn({ method: "POST" })
  .inputValidator((data) =>
    z.object({
      result: z.enum(["match", "no_match", "uncertain", "multiple_faces", "no_face", "no_profiles", "error"]),
      inferenceDurationMs: z.number().optional(),
      faceCount: z.number().optional(),
      similarityScore: z.number().optional(),
      studentId: z.string().uuid().optional(),
      terminalId: z.string().optional(),
      reason: z.string().optional(),
    }).parse(data)
  )
  .handler(async ({ data }) => {
    const supabase = supabaseAdmin;
    const { error } = await supabase.from("facial_attempts_logs").insert({
      result: data.result,
      inference_duration_ms: data.inferenceDurationMs ?? null,
      face_count: data.faceCount ?? 0,
      similarity_score: data.similarityScore ?? null,
      student_id: data.studentId ?? null,
      terminal_id: data.terminalId ?? null,
    });
    if (error) {
      console.error("[logFacialAttempt] Erro ao inserir log:", error);
      return { success: false, error: error.message };
    }
    return { success: true };
  });

/**
 * Registra a presença automática via reconhecimento facial.
 */
export const registerFacialAttendance = createServerFn({ method: "POST" })
  .inputValidator((data) =>
    z.object({
      studentId: z.string().uuid(),
      similarity: z.number(),
      terminalId: z.string().optional(),
    }).parse(data)
  )
  .handler(async ({ data }) => {
    const supabase = supabaseAdmin;
    
    // P0: Timezone America/Sao_Paulo
    const now = new Date();
    // Converta para o horário de Brasília usando Intl.DateTimeFormat
    const brtString = now.toLocaleString("en-US", { timeZone: "America/Sao_Paulo" });
    const brtDate = new Date(brtString);
    
    // ISO Date para attendance (YYYY-MM-DD no horário de Brasília)
    const year = brtDate.getFullYear();
    const month = String(brtDate.getMonth() + 1).padStart(2, '0');
    const day = String(brtDate.getDate()).padStart(2, '0');
    const todayISO = `${year}-${month}-${day}`;
    
    // Dia da semana BRT (0-6, onde 0=Domingo conforme padrão JS)
    const todayBRT = brtDate.getDay();

    // Determinar início da semana (Segunda-feira) em Brasília
    // Em JS getDay(): 0=Dom, 1=Seg...
    const dayOfWeek = brtDate.getDay();
    const diffToMonday = dayOfWeek === 0 ? -6 : 1 - dayOfWeek;
    const monday = new Date(brtDate);
    monday.setDate(brtDate.getDate() + diffToMonday);
    monday.setHours(0, 0, 0, 0);
    const mondayISO = monday.toISOString().split('T')[0];

    // 1. Validar Aluno e Perfil
    const { data: student, error: studentErr } = await supabase
      .from("students")
      .select(`
        id,
        status,
        facial_profiles(active),
        enrollments (
          status,
          plan:plans (
            weekly_frequency,
            unlimited
          )
        )
      `)
      .eq("id", data.studentId)
      .single();

    if (studentErr || !student) return { success: false, status: "ALUNO_NAO_ENCONTRADO" };
    
    // 2. Validar Saúde Financeira via Motor Central
    const { getStudentFinancialHealth } = await import("@/services/financial-motor.server");
    const health = await getStudentFinancialHealth(data.studentId);

    // No momento, inadimplente PODE usar biometria, mas validamos a autorização via motor
    if (!health.can_use_biometrics) return { success: false, status: "ACESSO_BLOQUEADO" };
    
    // Alerta de inadimplência (opcional, preparando para o futuro)
    const isLate = health.status_summary === "late";
    
    const profiles = student.facial_profiles as unknown as any[];
    const profile = profiles?.[0];
    if (!profile?.active) return { success: false, status: "PERFIL_INVALIDO" };

    // P2: Validação de Consentimento Real (facial_consents)
    const { data: consent, error: consentErr } = await supabase
      .from("facial_consents")
      .select("consent_given")
      .eq("student_id", data.studentId)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();

    if (consentErr || !consent?.consent_given) {
      return { success: false, status: "SEM_CONSENTIMENTO_VALIDO" };
    }

    // 2. Validar Turma e Horário (P0: Usando brtDate)
    const { data: eligibleClasses, error: classErr } = await supabase
      .from("classes")
      .select("id, name, start_time, end_time")
      .eq("active", true)
      .contains("weekdays", [todayBRT]);

    if (classErr) throw classErr;

    const activeClasses = (eligibleClasses || []).filter((c: any) => {
      const parts = c.start_time.split(':');
      const startH = parseInt(parts[0] || '0', 10);
      const startM = parseInt(parts[1] || '0', 10);
      
      const start = new Date(brtDate);
      start.setHours(startH, startM, 0, 0);

      const endParts = (c.end_time || '').split(':');
      const endH = endParts[0] ? parseInt(endParts[0], 10) : startH + 1;
      const endM = endParts[1] ? parseInt(endParts[1], 10) : startM;
      
      const end = new Date(brtDate);
      end.setHours(endH, endM, 0, 0);

      const windowStart = new Date(start.getTime() - 30 * 60000);
      return brtDate >= windowStart && brtDate <= end;
    });

    if (activeClasses.length === 0) {
      await supabase.from("facial_events").insert({
        student_id: data.studentId,
        recognized: true,
        confidence: data.similarity,
        device_label: data.terminalId || "terminal-01",
      });
      return { success: false, status: "FORA_DO_HORARIO" };
    }

    if (activeClasses.length > 1) return { success: false, status: "AMBIGUOUS_CLASS" };
    const targetClass = activeClasses[0];
    if (!targetClass) return { success: false, status: "FORA_DO_HORARIO" };

    // 3. Validar Frequência Semanal
    const { data: enrollmentData } = await supabase
      .from("enrollments")
      .select(`
        plan:plans (
          weekly_frequency,
          unlimited
        )
      `)
      .eq("id", health.active_enrollment_id!)
      .single();

    if (!enrollmentData) return { success: false, status: "MATRICULA_INATIVA" };
    const plan = (enrollmentData.plan as any);
    if (!plan.unlimited) {
      const { data: weeklyAttendance, error: weeklyErr } = await supabase
        .from("attendance")
        .select("attended_on")
        .eq("student_id", data.studentId)
        .gte("attended_on", mondayISO)
        .lte("attended_on", todayISO);

      if (weeklyErr) throw weeklyErr;

      // Contar dias distintos (unidade de consumo é o DIA)
      const distinctDays = new Set((weeklyAttendance || []).map(a => a.attended_on)).size;
      
      // Se o aluno já treinou hoje, distinctDays inclui hoje.
      // Se não treinou hoje, distinctDays é a contagem de dias passados na semana.
      const hasAttendedToday = (weeklyAttendance || []).some(a => a.attended_on === todayISO);
      
      if (!hasAttendedToday && distinctDays >= (plan.weekly_frequency || 0)) {
        return { success: false, status: "WEEKLY_LIMIT_REACHED" };
      }
    }

    // 4. Duplicidade Diária (Protegido por UNIQUE no DB)
    const { data: existing } = await supabase
      .from("attendance")
      .select("id")
      .eq("student_id", data.studentId)
      .eq("attended_on", todayISO)
      .maybeSingle();

    if (existing) return { success: true, status: "ALREADY_PRESENT" };

    // 4. Registrar
    await supabase.from("attendance").insert({
      student_id: data.studentId,
      class_id: targetClass.id,
      attended_on: todayISO,
      source: "facial",
    });

    await supabase.from("facial_events").insert({
      student_id: data.studentId,
      recognized: true,
      confidence: data.similarity,
      device_label: data.terminalId || "terminal-01",
    });

    return { success: true, status: "PRESENCA_REGISTRADA", className: targetClass.name };
  });
