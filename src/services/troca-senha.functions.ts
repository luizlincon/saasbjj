import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

/**
 * Troca a senha do PRÓPRIO usuário no servidor e só então limpa must_change_password (A3/P0).
 * Recebe a nova senha como prova: valida força/≠CPF, troca via auth.admin.updateUserById e limpa a flag.
 * Sem prova não limpa — chamar sem trocar não adianta mais. A senha nunca é logada.
 * Única server function liberada para quem ainda precisa trocar (middleware em start.ts).
 */
export const confirmarTrocaDeSenhaFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ novaSenha: z.string().min(8).max(72) }).parse(d))
  .handler(async ({ data, context }) => {
    const userId = (context as { userId?: string }).userId;
    if (!userId) throw new Error("Unauthorized");
    const { supabaseAdminBruto } = await import("@/integrations/supabase/client.server");
    const { trocarSenhaComProva } = await import("./troca-senha.server");
    const resultado = await trocarSenhaComProva(supabaseAdminBruto as never, userId, data.novaSenha);
    const { esquecerMustChange } = await import("@/lib/must-change.server");
    esquecerMustChange(userId);
    return resultado;
  });
