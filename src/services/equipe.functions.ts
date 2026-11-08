import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

const BELTS = [
  "branca", "cinza", "amarela", "laranja", "verde", "azul", "roxa", "marrom", "preta", "coral", "vermelha",
] as const;

const schema = z.object({
  fullName: z.string().trim().min(5, "Informe o nome completo.").max(120),
  email: z.string().trim().email("E-mail inválido.").max(160),
  phone: z.string().max(25).optional(),
  belt: z.enum(BELTS).optional(),
});

/** Cadastra um professor (login + registro + papel). Só administração. */
export const cadastrarProfessorFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) => schema.parse(data))
  .handler(async ({ data, context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { cadastrarProfessor } = await import("@/services/equipe.server");
    const admin: any = supabaseAdmin;
    const userId = (context as any).userId as string | undefined;
    if (!userId) throw new Error("Não autenticado.");

    const { data: papel } = await admin
      .from("user_roles")
      .select("role")
      .eq("user_id", userId)
      .in("role", ["admin", "admin_master"])
      // limit(1): quem acumula papéis (ex.: admin e admin_master) não pode ser barrado por erro de várias linhas.
      .limit(1)
      .maybeSingle();
    if (!papel) throw new Error("Acesso negado: somente administradores cadastram professores.");

    return cadastrarProfessor(admin, data);
  });
