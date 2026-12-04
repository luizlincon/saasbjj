import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

/** "Minhas aulas": turmas e presenças do aluno logado (ou dos dependentes de que é responsável). */
export const minhasAulasFn = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { minhasAulas } = await import("@/services/aluno-area.server");
    return minhasAulas({ supabase: supabaseAdmin as never, userId: (context as { userId: string }).userId });
  });

/** "Pagamentos feitos": só do aluno logado e dos dependentes dele (escopo no servidor). */
export const pagamentosFeitosFn = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { pagamentosFeitosDoUsuario } = await import("@/services/aluno-area.server");
    return pagamentosFeitosDoUsuario({ supabase: supabaseAdmin as never, userId: (context as { userId: string }).userId });
  });

/** "Meus dados": troca o WhatsApp da própria pessoa (alvo decidido no servidor pelo login). */
export const atualizarMeuTelefoneFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ telefone: z.string().max(30) }).parse(d))
  .handler(async ({ context, data }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { atualizarMeuTelefone } = await import("@/services/aluno-area.server");
    return atualizarMeuTelefone({ supabase: supabaseAdmin as never, userId: (context as { userId: string }).userId, telefone: data.telefone });
  });

/** "Meus avisos": histórico do que a academia enviou ao próprio login (escopo no servidor). */
export const meusAvisosFn = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { meusAvisos } = await import("@/services/aluno-area.server");
    return meusAvisos({ supabase: supabaseAdmin as never, userId: (context as { userId: string }).userId });
  });