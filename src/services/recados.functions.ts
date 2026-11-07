import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { validarNovoRecado } from "@/lib/recados/validar";

/**
 * Server functions dos recados em modal. O `userId` vem SEMPRE do middleware, nunca do payload.
 * Leitura (qualquer usuário logado) usa o cliente admin dentro de `recados.server.ts`, que só devolve recados que
 * se aplicam ao usuário; gestão (só administração) usa o cliente do próprio usuário, então a RLS também barra.
 */

const idRecado = z.object({ recadoId: z.string().uuid() });

/** Recados que o usuário logado deve ver agora (título e mensagem; nada de alvos nem de outros usuários). */
export const recadosPendentes = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { listarRecadosPendentes } = await import("./recados.server");
    return await listarRecadosPendentes({ supabase: supabaseAdmin, userId: context.userId });
  });

/** O usuário fechou o recado. Só grava se o recado se aplica a ele; caso contrário ignora sem erro. */
export const marcarRecadoLido = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data) => idRecado.parse(data))
  .handler(async ({ data, context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { marcarRecadoLido: marcar } = await import("./recados.server");
    await marcar({ supabase: supabaseAdmin, userId: context.userId, recadoId: data.recadoId });
    return { ok: true as const };
  });

async function exigirAdmin(supabase: {
  rpc: (nome: "is_admin") => PromiseLike<{ data: unknown }>;
}) {
  const { data: ehAdmin } = await supabase.rpc("is_admin");
  if (!ehAdmin) throw new Error("Sem permissão");
}

/** Cria um recado (só administração). Valida tamanho, período e alvos antes de gravar. */
export const criarRecado = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data) => validarNovoRecado(data))
  .handler(async ({ data, context }) => {
    await exigirAdmin(context.supabase);
    const { criarRecadoAdmin } = await import("./recados.server");
    return await criarRecadoAdmin({
      supabase: context.supabase,
      userId: context.userId,
      entrada: data,
    });
  });

/** Desativa um recado (só administração): some do modal de todo mundo e fica na lista como "desativado". */
export const desativarRecado = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data) => idRecado.parse(data))
  .handler(async ({ data, context }) => {
    await exigirAdmin(context.supabase);
    const { desativarRecadoAdmin } = await import("./recados.server");
    await desativarRecadoAdmin({ supabase: context.supabase, recadoId: data.recadoId });
    return { ok: true as const };
  });
