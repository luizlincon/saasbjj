import { QueryClient } from "@tanstack/react-query";
import { createRouter } from "@tanstack/react-router";
import { routeTree } from "./routeTree.gen";
import { supabase } from "@/integrations/supabase/client";

export const getRouter = () => {
  const queryClient = new QueryClient();

  const router = createRouter({
    routeTree,
    context: { 
      queryClient,
      supabase, // Inject Supabase into context for route guards
    },
    scrollRestoration: true,
    defaultPreloadStaleTime: 0,
  });

  return router;
};
