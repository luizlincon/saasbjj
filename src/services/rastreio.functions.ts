import { createServerFn } from "@tanstack/react-start";

/** ID do Pixel do Meta (público: vai no código da página). Nunca devolve token. `null` = Pixel não configurado. */
export const pixelPublicoFn = createServerFn({ method: "GET" }).handler(async () => {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { pixelPublico } = await import("./meta-capi.server");
  return { pixelId: await pixelPublico(supabaseAdmin as any) };
});
