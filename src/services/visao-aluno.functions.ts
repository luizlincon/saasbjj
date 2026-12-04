import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

/** Só o dono (e-mail fixo, conferido no servidor). Só leitura: devolve o que o aluno vê, sem criar sessão nem agir em nome dele. */
export const visaoDoAlunoFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ studentId: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { exigirAcessoVisaoDoAluno, visaoDoAluno } = await import("@/services/visao-aluno.server");
    const admin: any = supabaseAdmin;
    await exigirAcessoVisaoDoAluno(admin, (context as { userId?: string }).userId);
    return visaoDoAluno({ supabase: admin, studentId: data.studentId });
  });

/** Lista de alunos para escolher (nome e situação), com busca por nome. Só o dono (e-mail fixo, conferido no servidor). */
export const buscarAlunosParaVisaoFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ busca: z.string().max(80).default("") }).parse(d))
  .handler(async ({ data, context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { exigirAcessoVisaoDoAluno } = await import("@/services/visao-aluno.server");
    const admin: any = supabaseAdmin;
    await exigirAcessoVisaoDoAluno(admin, (context as { userId?: string }).userId);
    // `%` e `_` do texto digitado não podem virar curinga do LIKE; vírgula/parênteses quebrariam o filtro.
    const termo = data.busca.trim().replace(/[%_\\,()]/g, " ").replace(/\s+/g, " ");
    let consulta = admin
      .from("students")
      .select("id, full_name, status, is_minor, user_id, guardian_students(guardians(user_id))")
      .order("full_name")
      .limit(30);
    if (termo) consulta = consulta.ilike("full_name", `%${termo}%`);
    const { data: alunos, error } = await consulta;
    if (error) throw error;
    const { usuarioDoAluno } = await import("@/lib/visao-aluno");
    return ((alunos ?? []) as Array<{ id: string; full_name: string; status: string; is_minor: boolean; user_id: string | null; guardian_students: never }>).map((a) => ({
      id: a.id,
      full_name: a.full_name,
      status: a.status,
      is_minor: a.is_minor,
      temLogin: usuarioDoAluno(a) !== null,
    }));
  });

/** Gera o acesso de uso único à conta do aluno (o navegador troca a sessão com ele). Só o dono (e-mail fixo, conferido no servidor). */
export const entrarComoAlunoFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ studentId: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { exigirAcessoVisaoDoAluno, entrarComoAluno } = await import("@/services/visao-aluno.server");
    const admin: any = supabaseAdmin;
    const adminId = await exigirAcessoVisaoDoAluno(admin, (context as { userId?: string }).userId);
    return entrarComoAluno({ supabase: admin, adminId, studentId: data.studentId });
  });