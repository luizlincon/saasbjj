import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

/** Só o dono da academia (`admin_master`) contrata plano. */
async function exigirDonoDaAcademia(context: unknown): Promise<void> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const userId = (context as { userId?: string }).userId;
  if (!userId) throw new Error("Não autenticado.");
  const { data } = await (supabaseAdmin as any).from("user_roles").select("role").eq("user_id", userId).eq("role", "admin_master").limit(1);
  if (!data?.length) throw new Error("Acesso negado: somente o administrador principal da academia.");
}

/** Planos à venda + situação da academia (status, trial, plano atual, alunos). */
export const situacaoDaAssinaturaFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await exigirDonoDaAcademia(context);
    const { exigirAcademiaDoContexto } = await import("@/lib/tenant.server");
    const { supabaseAdminBruto, supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { estadoDeCobranca, contarAlunosQueOcupamVaga } = await import("./saas-assinatura.server");
    const { avisoDeCobranca, limiteDeAlunos } = await import("@/lib/saas-planos");
    const academiaId = exigirAcademiaDoContexto("assinatura");
    const estado = await estadoDeCobranca(academiaId);
    if (!estado) throw new Error("Academia não encontrada.");
    const { data: planos } = await supabaseAdminBruto.from("saas_planos").select("codigo, nome, preco_centavos, limite_alunos").eq("ativo", true).order("ordem");
    // Mesma conta que o servidor usa para bloquear (antes a tela contava também os inativos que já saíram).
    const alunosNoLimite = await contarAlunosQueOcupamVaga(supabaseAdmin as any, academiaId);
    return {
      status: estado.academia.status,
      trialAte: estado.academia.trialAte,
      planoAtual: estado.plano?.codigo ?? null,
      limiteDeAlunos: limiteDeAlunos(estado.academia, estado.plano),
      alunos: alunosNoLimite,
      aviso: avisoDeCobranca(estado.academia),
      planos: ((planos as { codigo: string; nome: string; preco_centavos: number; limite_alunos: number | null }[] | null) ?? []).map((p) => ({
        codigo: p.codigo,
        nome: p.nome,
        precoCentavos: p.preco_centavos,
        limiteAlunos: p.limite_alunos,
      })),
    };
  });

export const assinarPlanoFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z.object({
      planoCodigo: z.string().regex(/^[a-z0-9_]+$/).max(40),
      nome: z.string().trim().max(120).default(""),
      email: z.string().trim().max(160).default(""),
      cpfCnpj: z.string().default("").transform((s) => s.replace(/\D/g, "")),
    }).parse(d),
  )
  .handler(async ({ context, data }) => {
    await exigirDonoDaAcademia(context);
    const { exigirAcademiaDoContexto } = await import("@/lib/tenant.server");
    const { assinarPlano } = await import("./saas-cobranca.server");
    return assinarPlano(exigirAcademiaDoContexto("assinatura"), data.planoCodigo, { nome: data.nome, email: data.email, cpfCnpj: data.cpfCnpj });
  });
