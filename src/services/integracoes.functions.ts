import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

/** Só administração da academia (o `admin_master` de cada academia). */
async function exigirAdmin(context: unknown): Promise<void> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const userId = (context as { userId?: string }).userId;
  if (!userId) throw new Error("Não autenticado.");
  const { data } = await (supabaseAdmin as any).from("user_roles").select("role").eq("user_id", userId).in("role", ["admin", "admin_master"]).limit(1).maybeSingle();
  if (!data) throw new Error("Acesso negado: somente a administração.");
}

export const statusAsaasFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await exigirAdmin(context);
    const { statusDoAsaas } = await import("./integracoes.server");
    return statusDoAsaas();
  });

/** Devolve o token do webhook UMA vez: ele vai no painel do Asaas e não é mostrado de novo. */
export const salvarAsaasFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ apiKey: z.string().max(400) }).parse(d))
  .handler(async ({ context, data }) => {
    await exigirAdmin(context);
    const { salvarAsaas } = await import("./integracoes.server");
    return salvarAsaas(data.apiKey);
  });

const ENTRADA = z.object({
  nome: z.string().max(120),
  email: z.string().max(160),
  cpfCnpj: z.string().max(30),
  telefone: z.string().max(30),
  cep: z.string().max(12),
  endereco: z.string().max(150),
  numero: z.string().max(20),
  bairro: z.string().max(80),
  faturamentoMensal: z.number().max(10_000_000),
  tipoEmpresa: z.enum(["MEI", "LIMITED", "INDIVIDUAL", "ASSOCIATION"]).optional(),
  nascimento: z.string().max(10).optional(),
});

/** Abre a conta Asaas da academia (subconta). Só a administração; o titular termina o cadastro pelo e-mail do Asaas. */
export const criarSubcontaFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => ENTRADA.parse(d))
  .handler(async ({ context, data }) => {
    await exigirAdmin(context);
    const { criarSubcontaDaAcademia } = await import("./integracoes.server");
    return criarSubcontaDaAcademia(data);
  });

export const removerAsaasFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await exigirAdmin(context);
    const { removerAsaas } = await import("./integracoes.server");
    await removerAsaas();
    return { ok: true as const };
  });
