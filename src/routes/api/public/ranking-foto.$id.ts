import { createFileRoute } from "@tanstack/react-router";

/**
 * Foto de quem está no ranking de presença. O id é um UUID e o servidor só devolve a foto de aluno adulto, ativo e que
 * autorizou aparecer; qualquer outro caso é 404. Cache curto: a pessoa pode trocar a foto.
 */
export const Route = createFileRoute("/api/public/ranking-foto/$id")({
  server: {
    handlers: {
      GET: async ({ params }) => {
        if (!/^[0-9a-f-]{36}$/i.test(params.id)) return new Response("Not found", { status: 404 });
        const { supabaseAdminBruto: supabaseAdmin } = await import("@/integrations/supabase/client.server");
        const { fotoDoRanking } = await import("@/services/ranking.server");
        const foto = await fotoDoRanking(supabaseAdmin as never, params.id);
        if (!foto) return new Response("Not found", { status: 404 });
        return new Response(foto.bytes as BodyInit, {
          headers: { "Content-Type": foto.tipo, "Cache-Control": "public, max-age=60", "X-Content-Type-Options": "nosniff" },
        });
      },
    },
  },
});
