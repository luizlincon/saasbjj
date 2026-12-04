import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

/** Chave pública VAPID (não é segredo). `null` = notificações ainda não configuradas no servidor. */
export const chavePushFn = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async () => {
    const chave = process.env["VAPID_PUBLIC_KEY"];
    return { chave: chave && process.env["VAPID_PRIVATE_KEY"] && process.env["VAPID_SUBJECT"] ? chave : null };
  });

const base64url = z.string().min(1).max(300).regex(/^[A-Za-z0-9_-]+=*$/);

/** Guarda o aparelho do PRÓPRIO login (o dono vem do login, nunca do navegador). */
export const inscreverPushFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z
      .object({
        endpoint: z.string().url().max(1000),
        keys: z.object({ p256dh: base64url, auth: base64url }),
        aparelho: z.string().max(120).optional(),
      })
      .parse(d),
  )
  .handler(async ({ context, data }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { inscrever } = await import("@/services/push/push.server");
    return inscrever({
      supabase: supabaseAdmin as never,
      userId: (context as { userId: string }).userId,
      inscricao: { endpoint: data.endpoint, keys: data.keys },
      aparelho: data.aparelho,
    });
  });

export const cancelarPushFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ endpoint: z.string().max(1000) }).parse(d))
  .handler(async ({ context, data }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { cancelarInscricao } = await import("@/services/push/push.server");
    return cancelarInscricao({ supabase: supabaseAdmin as never, userId: (context as { userId: string }).userId, endpoint: data.endpoint });
  });

export const testarPushFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { criarEnvioPush } = await import("@/services/push/web-push.server");
    const enviar = criarEnvioPush(process.env);
    if (!enviar) throw new Error("As notificações ainda não foram ligadas no servidor.");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { enviarTeste } = await import("@/services/push/push.server");
    return enviarTeste({ supabase: supabaseAdmin as never, userId: (context as { userId: string }).userId, enviar });
  });
