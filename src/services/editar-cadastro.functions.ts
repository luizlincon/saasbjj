import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

/** Edita nome, telefone e nascimento do aluno. SÓ o super admin (`admin_master`), checado com o cliente de serviço. */
export const editarCadastroAlunoFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z.object({ studentId: z.string().uuid(), nome: z.string().max(200), telefone: z.string().max(40), nascimento: z.string().max(10) }).parse(d),
  )
  .handler(async ({ data, context }) => {
    const userId = (context as { userId?: string }).userId;
    if (!userId) throw new Error("Sem permissão");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const admin = supabaseAdmin as any;
    const { data: papel } = await admin.from("user_roles").select("role").eq("user_id", userId).eq("role", "admin_master").limit(1).maybeSingle();
    if (!papel) throw new Error("Só o super admin pode editar o cadastro.");

    const { validarCadastro } = await import("@/lib/editar-cadastro");
    const { brtParts } = await import("@/lib/brt");
    const v = validarCadastro(data, brtParts(new Date()).todayISO);
    if (!v.ok) throw new Error(v.erro);

    const { data: aluno, error: eLer } = await admin.from("students").select("id, people_id").eq("id", data.studentId).maybeSingle();
    if (eLer || !aluno) throw new Error("Aluno não encontrado.");

    const campos = { full_name: v.dados.nome, phone: v.dados.telefone, birth_date: v.dados.nascimento };
    const { error: eAluno } = await admin.from("students").update(campos).eq("id", aluno.id);
    if (eAluno) {
      console.error("[editar-cadastro] students", eAluno);
      throw new Error("Não foi possível salvar agora. Tente de novo.");
    }
    // Mantém a pessoa (people) em sincronia; falha aqui não desfaz o aluno, só fica no log.
    if (aluno.people_id) {
      const { error: ePessoa } = await admin.from("people").update(campos).eq("id", aluno.people_id);
      if (ePessoa) console.error("[editar-cadastro] people", ePessoa);
    }
    return { ok: true as const };
  });
