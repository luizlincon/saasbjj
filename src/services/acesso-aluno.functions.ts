import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

/** Só administração vê e-mails de login e redefine senha. Professor não. */
async function exigirAdmin(supabase: { rpc: (nome: string) => PromiseLike<{ data: unknown }> }) {
  const { data: isAdmin } = await supabase.rpc("is_admin");
  if (!isAdmin) throw new Error("Apenas a administração pode ver e alterar o acesso dos alunos.");
}

export const consultarAcessosFn = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ studentId: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    await exigirAdmin(context.supabase as never);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { consultarAcessos } = await import("./acesso-aluno.server");
    return consultarAcessos(supabaseAdmin, data.studentId);
  });

const pedido = z.object({
  studentId: z.string().uuid(),
  alvo: z.object({ tipo: z.enum(["aluno", "responsavel"]), id: z.string().uuid() }),
  modo: z.enum(["cpf", "gerar", "definir"]),
  senha: z.string().max(200).optional(),
  novoEmail: z.string().max(200).optional(),
});

export const aplicarAcessoFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => pedido.parse(d))
  .handler(async ({ data, context }) => {
    await exigirAdmin(context.supabase as never);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { randomInt } = await import("node:crypto");
    const { aplicarAcesso } = await import("./acesso-aluno.server");
    const resultado = await aplicarAcesso(data, { admin: supabaseAdmin, sortear: (n) => randomInt(n) });
    // Sem a senha no log: só quem pediu, o aluno e o tipo de redefinição.
    console.info("[acesso] senha redefinida", { por: (context as { userId?: string }).userId, aluno: data.studentId, alvo: data.alvo, modo: data.modo, criada: resultado.criada });
    return resultado;
  });
