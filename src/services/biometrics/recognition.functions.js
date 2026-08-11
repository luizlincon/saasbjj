import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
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
        .eq("consent_given", true)
        .in("student.status", ["ativo", "inadimplente"]);
    if (error)
        throw new Error("Falha ao carregar perfis.");
    return (data || [])
        .filter((p) => p.student)
        .map((p) => ({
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
    .inputValidator((data) => z.object({
    result: z.enum(["match", "no_match", "uncertain", "multiple_faces", "no_face"]),
    inferenceDurationMs: z.number().optional(),
    faceCount: z.number().optional(),
    similarityScore: z.number().optional(),
    studentId: z.string().uuid().optional(),
    terminalId: z.string().optional(),
}).parse(data))
    .handler(async ({ data }) => {
    const supabase = supabaseAdmin;
    await supabase.from("facial_attempts_logs").insert({
        result: data.result,
        inference_duration_ms: data.inferenceDurationMs ?? null,
        face_count: data.faceCount ?? 0,
        similarity_score: data.similarityScore ?? null,
        student_id: data.studentId ?? null,
        terminal_id: data.terminalId ?? null,
    });
    return { success: true };
});
/**
 * Registra a presença automática via reconhecimento facial.
 */
export const registerFacialAttendance = createServerFn({ method: "POST" })
    .inputValidator((data) => z.object({
    studentId: z.string().uuid(),
    similarity: z.number(),
    terminalId: z.string().optional(),
}).parse(data))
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
    // 1. Validar Aluno e Perfil
    const { data: student, error: studentErr } = await supabase
        .from("students")
        .select(`
        id,
        status,
        facial_profiles(active)
      `)
        .eq("id", data.studentId)
        .single();
    if (studentErr || !student)
        return { success: false, status: "ALUNO_NAO_ENCONTRADO" };
    if (student.status !== 'ativo' && student.status !== 'inadimplente')
        return { success: false, status: "ALUNO_INATIVO" };
    const profiles = student.facial_profiles;
    const profile = profiles?.[0];
    if (!profile?.active)
        return { success: false, status: "PERFIL_INVALIDO" };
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
    if (classErr)
        throw classErr;
    const activeClasses = (eligibleClasses || []).filter(c => {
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
    if (activeClasses.length > 1)
        return { success: false, status: "AMBIGUOUS_CLASS" };
    const targetClass = activeClasses[0];
    if (!targetClass)
        return { success: false, status: "FORA_DO_HORARIO" };
    // P1: Validação do Vínculo Aluno/Turma (class_enrollments)
    const { data: enrollment, error: enrollErr } = await supabase
        .from("class_enrollments")
        .select("id")
        .eq("student_id", data.studentId)
        .eq("class_id", targetClass.id)
        .eq("active", true)
        .maybeSingle();
    if (enrollErr || !enrollment) {
        return { success: false, status: "STUDENT_NOT_ENROLLED_IN_CLASS" };
    }
    // 3. Duplicidade (Protegido por UNIQUE no DB)
    const { data: existing } = await supabase
        .from("attendance")
        .select("id")
        .eq("student_id", data.studentId)
        .eq("attended_on", todayISO)
        .eq("class_id", targetClass.id)
        .maybeSingle();
    if (existing)
        return { success: true, status: "ALREADY_PRESENT" };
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
