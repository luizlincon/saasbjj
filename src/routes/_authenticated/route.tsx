import { createFileRoute, Outlet, redirect } from "@tanstack/react-router";
import { RecadoModal } from "@/components/recados/RecadoModal";
import { supabase } from "@/integrations/supabase/client";
import { CarregandoDivertido } from "@/components/xadrez/CarregandoDivertido";

export const Route = createFileRoute("/_authenticated")({
  ssr: false,
  pendingComponent: () => (
    <div className="flex min-h-screen items-center justify-center bg-background">
      <CarregandoDivertido />
    </div>
  ),
  beforeLoad: async () => {
    const { data, error } = await supabase.auth.getUser();
    if (error || !data.user) {
      // Havia login guardado neste aparelho e ele não vale mais: a tela de login explica que a sessão acabou.
      try {
        if (Object.keys(localStorage).some((k) => /^sb-.*-auth-token$/.test(k))) sessionStorage.setItem("sessao-expirada", "1");
      } catch {
        /* sem armazenamento: só não mostra o aviso */
      }
      throw redirect({ to: "/auth" });
    }
    return { user: data.user };
  },
  component: () => (
    <>
      <Outlet />
      <RecadoModal />
    </>
  ),
});
