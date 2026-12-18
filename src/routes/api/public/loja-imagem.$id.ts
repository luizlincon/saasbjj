import { createFileRoute } from "@tanstack/react-router";

/** Foto de produto da +Progressive Shop. Pública; o id é um UUID e a resposta é cacheável (a foto de um id nunca muda). */
export const Route = createFileRoute("/api/public/loja-imagem/$id")({
  server: {
    handlers: {
      GET: async ({ params }) => {
        const { supabaseAdminBruto: supabaseAdmin } = await import("@/integrations/supabase/client.server");
        const { lerImagem } = await import("@/services/loja.server");
        const img = await lerImagem(supabaseAdmin, params.id);
        if (!img) return new Response("Not found", { status: 404 });
        return new Response(new Uint8Array(img.bytes), {
          headers: { "Content-Type": img.tipo, "Cache-Control": "public, max-age=31536000, immutable", "X-Content-Type-Options": "nosniff" },
        });
      },
    },
  },
});
