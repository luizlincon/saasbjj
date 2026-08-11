import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { supabaseAdmin } from "@/integrations/supabase/client.server";

/**
 * Busca perfis faciais elegíveis para o terminal.
 * Retorna apenas o mínimo necessário para a comparação local:
 * ID do aluno, primeiro nome, status e o descritor facial.
 */
export const getEligibleFacialProfiles = createServerFn({ method: "GET" })
  .handler(async () => {
    const supabase = supabaseAdmin;

    // Apenas alunos com:
    // 1. Perfil facial ativo
    // 2. Consentimento dado
    // 3. Aluno com status 'ativo' ou 'inadimplente' (inadimplente ainda pode ser reconhecido, mesmo que o terminal bloqueie depois)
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

    if (error) {
      console.error("Erro ao buscar perfis faciais:", error);
      throw new Error("Falha ao carregar perfis para o terminal.");
    }

    // Filtrar nulos (alunos deletados ou que não deram match no join in)
    // E formatar para o frontend
    return (data || [])
      .filter((p: any) => p.student)
      .map((p: any) => ({
        studentId: p.student.id,
        firstName: p.student.full_name.split(" ")[0],
        status: p.student.status,
        descriptor: p.descriptor, // O descritor é um Json (array de floats)
      }));
  });

/**
 * Registra uma tentativa de reconhecimento no modo laboratório.
 */
export const logFacialAttempt = createServerFn({ method: "POST" })
  .inputValidator((data) =>
    z.object({
      result: z.enum(["match", "no_match", "uncertain", "multiple_faces", "no_face"]),
      inferenceDurationMs: z.number().optional(),
      faceCount: z.number().optional(),
      similarityScore: z.number().optional(),
      studentId: z.string().uuid().optional(),
      terminalId: z.string().optional(),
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
      console.error("Erro ao registrar log de reconhecimento:", error);
      return { success: false };
    }

    return { success: true };
  });
