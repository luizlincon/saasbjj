import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { fotoValida } from "@/lib/foto-perfil";

const schema = z.object({
  studentId: z.string().uuid(),
  /** JPEG já recortado no navegador (data URL), ou `null` para remover a foto. */
  foto: z
    .string()
    .nullable()
    .refine((f) => f === null || fotoValida(f), "Foto inválida ou grande demais."),
});

/**
 * Salva (ou remove) a foto de perfil do aluno. A equipe (admin, admin master e professor), o próprio aluno ou o responsável
 * financeiro dele. A foto é um JPEG pequeno
 * guardado na própria linha do aluno (`students.photo_url`): o sistema não tem serviço de arquivos.
 */
export const salvarFotoAlunoFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => schema.parse(d))
  .handler(async ({ data, context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const admin: any = supabaseAdmin;
    const userId = (context as { userId?: string }).userId;
    if (!userId) throw new Error("Não autenticado.");
    const { data: papel } = await admin
      .from("user_roles")
      .select("role")
      .eq("user_id", userId)
      .in("role", ["admin", "admin_master", "teacher"])
      .limit(1)
      .maybeSingle();
    if (!papel) {
      // Fora da equipe: só o próprio aluno, ou o responsável financeiro de uma matrícula dele.
      const { data: aluno } = await admin.from("students").select("user_id").eq("id", data.studentId).maybeSingle();
      let pode = !!aluno?.user_id && aluno.user_id === userId;
      if (!pode && aluno) {
        const { data: ms } = await admin.from("enrollments").select("guardians:payer_guardian_id(user_id)").eq("student_id", data.studentId);
        pode = ((ms ?? []) as { guardians: { user_id: string | null } | null }[]).some((m) => m.guardians?.user_id === userId);
      }
      if (!pode) throw new Error("Acesso negado.");
    }

    const { error } = await admin.from("students").update({ photo_url: data.foto }).eq("id", data.studentId);
    if (error) throw new Error("Não foi possível salvar a foto.");
    return { success: true };
  });
