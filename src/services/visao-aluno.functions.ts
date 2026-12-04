import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

/** Só o Admin master. Só leitura: devolve o que o aluno vê, sem criar sessão nem agir em nome dele. */
export const visaoDoAlunoFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ studentId: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { exigirAdminMaster, visaoDoAluno } = await import("@/services/visao-aluno.server");
    const admin: any = supabaseAdmin;
    await exigirAdminMaster(admin, (context as { userId?: string }).userId);
    return visaoDoAluno({ supabase: admin, studentId: data.studentId });
  });

/** Lista de alunos para escolher (nome e situação), com busca por nome. Só o Admin master. */
export const buscarAlunosParaVisaoFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ busca: z.string().max(80).default("") }).parse(d))
  .handler(async ({ data, context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { exigirAdminMaster } = await import("@/services/visao-aluno.server");
    const admin: any = supabaseAdmin;
    await exigirAdminMaster(admin, (context as { userId?: string }).userId);
    // `%` e `_` do texto digitado não podem virar curinga do LIKE; vírgula/parênteses quebrariam o filtro.
    const termo = data.busca.trim().replace(/[%_\\,()]/g, " ").replace(/\s+/g, " ");
    let consulta = admin.from("students").select("id, full_name, status, is_minor").order("full_name").limit(30);
    if (termo) consulta = consulta.ilike("full_name", `%${termo}%`);
    const { data: alunos, error } = await consulta;
    if (error) throw error;
    return (alunos ?? []) as Array<{ id: string; full_name: string; status: string; is_minor: boolean }>;
  });
