import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { SLOTS } from "@/lib/quest-baus";

const SLOT = z.enum(SLOTS);

/** Equipa um item no Gorila de um aluno do usuário (ou dependente). O banco confere que o aluno tem o item. */
export const equiparItemFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data) =>
    z.object({ studentId: z.string().uuid(), itemId: z.string().uuid() }).parse(data),
  )
  .handler(async ({ data, context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { equiparItemDoUsuario } = await import("@/services/quest-visual.server");
    return equiparItemDoUsuario({
      supabase: supabaseAdmin as never,
      userId: (context as { userId: string }).userId,
      studentId: data.studentId,
      itemId: data.itemId,
    });
  });

/** Tira a peça de um tipo do Gorila de um aluno do usuário (ou dependente). */
export const desequiparSlotFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data) => z.object({ studentId: z.string().uuid(), slot: SLOT }).parse(data))
  .handler(async ({ data, context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { desequiparSlotDoUsuario } = await import("@/services/quest-visual.server");
    return desequiparSlotDoUsuario({
      supabase: supabaseAdmin as never,
      userId: (context as { userId: string }).userId,
      studentId: data.studentId,
      slot: data.slot,
    });
  });
