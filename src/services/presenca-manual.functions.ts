import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

const schema = z.object({
  studentId: z.string().uuid(),
  classId: z.string().uuid().nullish(),
});

/** Presença lançada à mão pela equipe (ver `presenca-manual.server.ts`). Só admin, admin master e professor. */
export const registrarPresencaManualFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) => schema.parse(data))
  .handler(async ({ data, context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { registrarPresencaManual } = await import("@/services/presenca-manual.server");
    const { getStudentFinancialHealth } = await import("@/services/financial-motor.server");
    const admin: any = supabaseAdmin;
    const userId = (context as any).userId as string | undefined;
    if (!userId) throw new Error("Não autenticado.");

    const { data: papel } = await admin
      .from("user_roles")
      .select("role")
      .eq("user_id", userId)
      .in("role", ["admin", "admin_master", "teacher"])
      // limit(1): quem acumula papéis (ex.: admin e admin_master) não pode ser barrado por erro de várias linhas.
      .limit(1)
      .maybeSingle();
    if (!papel) throw new Error("Acesso negado: somente a equipe lança presença.");

    return registrarPresencaManual(
      { studentId: data.studentId, classId: data.classId ?? null, usuarioId: userId },
      { supabase: admin, saude: getStudentFinancialHealth },
    );
  });
