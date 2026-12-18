import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

/**
 * "Primeiros passos" da academia: lê o que já existe (dados, planos, turmas, alunos, Asaas, WhatsApp, assinatura) e devolve o
 * progresso. Só leitura, só administração. `incluirWhatsApp` chama a Evolution (rede): o lembrete do painel não pede.
 */
export const progressoDoOnboardingFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ incluirWhatsApp: z.boolean().default(false) }).parse(d ?? {}))
  .handler(async ({ data, context }) => {
    const { data: ehAdmin } = await context.supabase.rpc("is_admin");
    if (!ehAdmin) return { progresso: null };

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { academiaDoContexto } = await import("@/lib/tenant.server");
    const academiaId = academiaDoContexto();
    if (!academiaId) return { progresso: null };
    const admin = supabaseAdmin as any;

    const contar = async (tabela: string, filtro?: (q: any) => any): Promise<number> => {
      let q = admin.from(tabela).select("id", { count: "exact", head: true });
      if (filtro) q = filtro(q);
      const { count, error } = await q;
      if (error) throw error;
      return count ?? 0;
    };

    const [{ data: cfg }, planos, turmas, alunos, asaas, assinatura] = await Promise.all([
      admin.from("academy_settings").select("address, phone, whatsapp").maybeSingle(),
      contar("plans", (q) => q.eq("active", true)),
      contar("classes", (q) => q.eq("active", true)),
      contar("students"),
      import("./integracoes.server").then((m) => m.statusDoAsaas()),
      (async () => {
        const { supabaseAdminBruto } = await import("@/integrations/supabase/client.server");
        const { data: a } = await supabaseAdminBruto.from("academia_assinaturas").select("plano_codigo").eq("academia_id", academiaId).maybeSingle();
        return !!(a as { plano_codigo?: string } | null)?.plano_codigo;
      })(),
    ]);

    let whatsappConectado: boolean | null = null;
    if (data.incluirWhatsApp) {
      try {
        const { configDoEnv, consultarEstado } = await import("./avisos/canais/evolution-conexao.server");
        const c = configDoEnv(process.env, academiaId);
        whatsappConectado = c ? (await consultarEstado(c)) === "conectado" : false;
      } catch {
        whatsappConectado = null;
      }
    }

    const preenchido = (v: unknown) => typeof v === "string" && v.trim().length > 0;
    const c = (cfg ?? {}) as { address?: string | null; phone?: string | null; whatsapp?: string | null };
    const { progressoDoOnboarding } = await import("@/lib/onboarding");
    return {
      progresso: progressoDoOnboarding({
        dadosPreenchidos: preenchido(c.address) && (preenchido(c.phone) || preenchido(c.whatsapp)),
        asaasConfigurado: asaas.configurado,
        whatsappConectado,
        planoContratado: assinatura,
        planosDeMensalidade: planos,
        turmas,
        alunos,
      }),
    };
  });
