import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

/** Alunos da turma da hora, para o terminal repassar ao serviço de reconhecimento (ver `terminal-contexto.server.ts`). */
export const alunosDaTurmaAgora = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { alunosDaTurmaAgoraInternal } = await import("./terminal-contexto.server");
    return alunosDaTurmaAgoraInternal(
      { supabase: context.supabase, userId: context.userId },
      supabaseAdmin as never,
    );
  });
