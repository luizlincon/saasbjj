import { createServerFn } from "@tanstack/react-start";
import { getRequest } from "@tanstack/react-start/server";
import { z } from "zod";
import { LimitadorDeTentativas } from "@/lib/segunda-via";

/** ID do Pixel do Meta (público: vai no código da página). Nunca devolve token. `null` = Pixel não configurado. */
export const pixelPublicoFn = createServerFn({ method: "GET" }).handler(async () => {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { pixelPublico } = await import("./meta-capi.server");
  return { pixelId: await pixelPublico(supabaseAdmin as any) };
});

const porIp = new LimitadorDeTentativas(60, 10 * 60_000);

/** Chamado pelo site quando alguém chega por link com UTM/anúncio. Pública, limitada por IP, nunca falha para quem visita. */
export const registrarVisitaFn = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) => z.object({ visitante: z.string().max(64), rastreio: z.unknown() }).parse(d))
  .handler(async ({ data }) => {
    const h = getRequest()?.headers;
    const ip = (h?.get("x-forwarded-for")?.split(",")[0] ?? h?.get("x-real-ip") ?? "desconhecido").trim();
    if (!porIp.tentar(ip)) return { ok: true as const };
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { registrarVisitaSemFalhar } = await import("./rastreio-visitas.server");
    await registrarVisitaSemFalhar(supabaseAdmin as any, data);
    return { ok: true as const };
  });
