import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

async function ehDono(userId: string | undefined): Promise<boolean> {
  if (!userId) return false;
  const { supabaseAdminBruto } = await import("@/integrations/supabase/client.server");
  const { data } = await supabaseAdminBruto.from("saas_donos").select("user_id").eq("user_id", userId).maybeSingle();
  return !!data;
}

/** O menu usa para mostrar (ou não) o item "SaaS". Quem não é dono recebe `false`, nunca erro. */
export const souDonoDoSaasFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => ({ dono: await ehDono((context as { userId?: string }).userId) }));

/** Todas as academias, com plano e número de alunos. SÓ o dono da plataforma (`saas_donos`). */
export const painelSaasFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    if (!(await ehDono((context as { userId?: string }).userId))) throw new Error("Acesso negado: somente o dono da plataforma.");
    const { supabaseAdminBruto } = await import("@/integrations/supabase/client.server");
    const { resumirSaas } = await import("@/lib/saas-painel");
    const { data: acs, error } = await supabaseAdminBruto.from("academias").select("id, nome, slug, status, trial_ate, criada_em").order("criada_em", { ascending: false });
    if (error) throw error;
    const { data: ass } = await supabaseAdminBruto.from("academia_assinaturas").select("academia_id, plano_codigo");
    const { data: planos } = await supabaseAdminBruto.from("saas_planos").select("codigo, nome, preco_centavos, limite_alunos");
    const planoDe = new Map((planos ?? []).map((p) => [p.codigo, p]));
    const codigoDe = new Map((ass ?? []).map((a) => [a.academia_id, a.plano_codigo]));

    const linhas = await Promise.all(
      (acs ?? []).map(async (a) => {
        const { contarAlunosQueOcupamVaga } = await import("./saas-assinatura.server");
        const alunos = await contarAlunosQueOcupamVaga(supabaseAdminBruto as never, a.id);
        const plano = planoDe.get(codigoDe.get(a.id) ?? "");
        return {
          id: a.id,
          nome: a.nome,
          slug: a.slug,
          status: a.status as never,
          trialAte: a.trial_ate,
          criadaEm: a.criada_em,
          planoCodigo: plano?.codigo ?? null,
          planoNome: plano?.nome ?? null,
          precoCentavos: plano?.preco_centavos ?? null,
          limiteAlunos: plano?.limite_alunos ?? null,
          alunos,
        };
      }),
    );
    return { linhas, resumo: resumirSaas(linhas) };
  });

/** Faixa de cobrança do painel da academia: só a administração enxerga; `null` = nada a mostrar. */
export const avisoDeCobrancaFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const userId = (context as { userId?: string }).userId;
    if (!userId) return { aviso: null };
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: papeis } = await (supabaseAdmin as any).from("user_roles").select("role").eq("user_id", userId).in("role", ["admin", "admin_master"]).limit(1);
    if (!papeis?.length) return { aviso: null };
    const { academiaDoContexto } = await import("@/lib/tenant.server");
    const academiaId = academiaDoContexto();
    if (!academiaId) return { aviso: null };
    const { estadoDeCobranca } = await import("./saas-assinatura.server");
    const { avisoDeCobranca } = await import("@/lib/saas-planos");
    const estado = await estadoDeCobranca(academiaId);
    return { aviso: estado ? avisoDeCobranca(estado.academia) : null };
  });
