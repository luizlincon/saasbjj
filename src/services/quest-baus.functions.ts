import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

/**
 * Abre um baú. O navegador só manda o id do baú: o servidor confere que ele é de um aluno do próprio usuário (ou de um dependente) e
 * sorteia o item. Repetir a chamada devolve a abertura que já aconteceu, sem entregar de novo.
 */
export const abrirBauFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data) => z.object({ bauId: z.string().uuid() }).parse(data))
  .handler(async ({ data, context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { abrirBauDoUsuario } = await import("@/services/quest-baus.server");
    return abrirBauDoUsuario({
      supabase: supabaseAdmin as never,
      userId: (context as { userId: string }).userId,
      bauId: data.bauId,
    });
  });

/** O aluno viu a revelação do baú (só visual; o item já estava na coleção). */
export const revelarBauFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data) => z.object({ bauId: z.string().uuid() }).parse(data))
  .handler(async ({ data, context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { revelarBauDoUsuario } = await import("@/services/quest-baus.server");
    return revelarBauDoUsuario({
      supabase: supabaseAdmin as never,
      userId: (context as { userId: string }).userId,
      bauId: data.bauId,
    });
  });

/** Concede um baú a um aluno (ex.: Baú Especial de um evento). Só a administração; grava quem concedeu. */
export const concederBauFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data) =>
    z.object({ studentId: z.string().uuid(), categoriaId: z.string().uuid() }).parse(data),
  )
  .handler(async ({ data, context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { ehAdministracao } = await import("@/services/permissoes.server");
    const userId = (context as { userId: string }).userId;
    if (!(await ehAdministracao(supabaseAdmin as never, userId))) throw new Error("Sem permissão");
    const { concederBauManual } = await import("@/services/quest-baus.server");
    return concederBauManual({
      supabase: supabaseAdmin as never,
      studentId: data.studentId,
      categoriaId: data.categoriaId,
      concedidoPor: userId,
    });
  });
