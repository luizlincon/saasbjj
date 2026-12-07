import { QueryClient } from "@tanstack/react-query";
import { createRouter } from "@tanstack/react-router";
import { routeTree } from "./routeTree.gen";
import { supabase } from "@/integrations/supabase/client";

export const getRouter = () => {
  // 10 s de frescor: evita consulta repetida em rajada (passar o mouse e clicar, abrir e voltar), sem deixar dado velho de verdade.
  // Dado que quase nunca muda (menu, banners) tem `staleTime` maior na própria consulta.
  const queryClient = new QueryClient({
    defaultOptions: { queries: { staleTime: 10_000, retry: 1 } },
  });

  const router = createRouter({
    routeTree,
    context: { 
      queryClient,
      supabase, // Inject Supabase into context for route guards
    },
    scrollRestoration: true,
    // Carrega o código da aba (e confere a barreira) quando o dedo/mouse chega no link, antes do clique.
    defaultPreload: "intent",
    defaultPreloadStaleTime: 30_000,
  });

  return router;
};
