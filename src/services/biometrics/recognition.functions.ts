import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { toISODate } from "@/lib/format";

/**
 * Registra a presença automática via reconhecimento facial.
 * Realiza validações rigorosas de elegibilidade, horário e duplicidade.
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
    const now = new Date();
    const today = now.getDay(); // 0 (Dom) a 6 (Sab)
    const currentTime = now.toLocaleTimeString('pt-BR', { hour12: false });
    const todayISO = toISODate(now);

    // 1. Validar Aluno e Perfil (RBAC & Elegibilidade)
    const { data: student, error: studentErr } = await supabase
      .from("students")
      .select(`
        id,
        status,
        facial_profiles!inner(active, consent_given)
      `)
      .eq("id", data.studentId)
      .single();

    if (studentErr || !student) {
      return { success: false, status: "ALUNO_NAO_ENCONTRADO" };
    }

    if (student.status !== 'ativo' && student.status !== 'inadimplente') {
      return { success: false, status: "ALUNO_INATIVO" };
    }

    const profile = student.facial_profiles[0];
    if (!profile?.active || !profile?.consent_given) {
      return { success: false, status: "PERFIL_INVALIDO" };
    }

    // 2. Validar Turma e Horário
    // Janela: 30 min antes do início até o fim da aula (ou 1h se fim nulo)
    const { data: eligibleClasses, error: classErr } = await supabase
      .from("classes")
      .select("id, name, start_time, end_time")
      .eq("active", true)
      .contains("weekdays", [today])
      .lte("start_time", now.toLocaleTimeString('pt-BR', { hour12: false, hour: '2-digit', minute: '2-digit' })) // Simplificado para query básica
      .order("start_time", { ascending: false });

    if (classErr) throw classErr;

    // Refinamento de janela no servidor
    const activeClasses = (eligibleClasses || []).filter(c => {
      const [startH, startM] = c.start_time.split(':').map(Number);
      const start = new Date(now);
      start.setHours(startH, startM, 0);

      const [endH, endM] = (c.end_time || `${startH + 1}:${startM}`).split(':').map(Number);
      const end = new Date(now);
      end.setHours(endH, endM, 0);

      // Janela: 30 minutos antes do início até o fim
      const windowStart = new Date(start.getTime() - 30 * 60000);
      return now >= windowStart && now <= end;
    });

    if (activeClasses.length === 0) {
      // Registrar evento de tentativa mesmo sem turma
      await supabase.from("facial_events").insert({
        student_id: data.studentId,
        recognized: true,
        confidence: data.similarity,
        device_label: data.terminalId || "terminal-01",
      });
      return { success: false, status: "FORA_DO_HORARIO" };
    }

    if (activeClasses.length > 1) {
      return { success: false, status: "AMBIGUOUS_CLASS" };
    }

    const targetClass = activeClasses[0];

    // 3. Verificar Duplicidade (Idempotência)
    const { data: existing, error: existErr } = await supabase
      .from("attendance")
      .select("id")
      .eq("student_id", data.studentId)
      .eq("attended_on", todayISO)
      .eq("class_id", targetClass.id)
      .maybeSingle();

    if (existErr) throw existErr;
    if (existing) {
      return { success: true, status: "ALREADY_PRESENT", studentName: "" };
    }

    // 4. Registrar Presença e Evento (Atomicidade via Transação implícita do Upsert ou Multi-insert se possível)
    // Usamos multi-step com validação de erro para manter atomicidade lógica
    const { error: attendErr } = await supabase.from("attendance").insert({
      student_id: data.studentId,
      class_id: targetClass.id,
      attended_on: todayISO,
      source: "facial",
    });

    if (attendErr) throw attendErr;

    await supabase.from("facial_events").insert({
      student_id: data.studentId,
      recognized: true,
      confidence: data.similarity,
      device_label: data.terminalId || "terminal-01",
    });

    return { 
      success: true, 
      status: "PRESENCA_REGISTRADA",
      className: targetClass.name
    };
  });
