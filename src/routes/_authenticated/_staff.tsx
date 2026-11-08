import { createFileRoute, Outlet, redirect } from "@tanstack/react-router";
import { supabase } from "@/integrations/supabase/client";

/** Área de equipe (admin_master, admin ou professor). Alunos não entram. */
export const Route = createFileRoute("/_authenticated/_staff")({
  ssr: false,
  beforeLoad: async () => {
    const { data: userRes } = await supabase.auth.getUser();
    const uid = userRes.user?.id;
    if (!uid) throw redirect({ to: "/auth" });
    
    const { data } = await supabase
      .from("user_roles")
      .select("role")
      .eq("user_id", uid)
      .in("role", ["admin_master", "admin", "teacher"])
      // limit(1): quem acumula papéis (ex.: admin e admin_master) não pode ser barrado por erro de várias linhas.
      .limit(1)
      .maybeSingle();
      
    if (!data) throw redirect({ to: "/acesso-negado" });
  },
  component: () => <Outlet />,
});