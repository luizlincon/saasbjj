import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

const idDoDesafio = z.object({ desafioId: z.string().uuid() });

/** A criança marca o desafio como feito (o servidor confere que o desafio é dela ou de um dependente do usuário). */
export const concluirDesafioFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => idDoDesafio.parse(d))
  .handler(async ({ context, data }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { concluirDesafio } = await import("@/services/quest-desafios.server");
    return concluirDesafio({ supabase: supabaseAdmin as never, userId: (context as { userId: string }).userId, desafioId: data.desafioId });
  });

/** O responsável aprova informando o TOKEN. O que vale é a conferência no servidor; o resultado nunca revela dígitos do telefone. */
export const aprovarDesafioFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => idDoDesafio.extend({ token: z.string().max(20) }).parse(d))
  .handler(async ({ context, data }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { aprovarDesafio } = await import("@/services/quest-desafios.server");
    return aprovarDesafio({ supabase: supabaseAdmin as never, userId: (context as { userId: string }).userId, desafioId: data.desafioId, token: data.token });
  });
