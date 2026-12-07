import { createFileRoute, Outlet, redirect } from "@tanstack/react-router";
import { temAlgumPapel, usuarioDaBarreira } from "@/lib/guarda-de-rota";

/**
 * Camada administrativa. A autorização real é do banco (RLS + funções
 * SECURITY DEFINER); esta barreira apenas evita que a tela abra.
 */
export const Route = createFileRoute("/_authenticated/_admin")({
  ssr: false,
  beforeLoad: async () => {
    const user = await usuarioDaBarreira();
    if (!user) throw redirect({ to: "/auth" });
    if (!(await temAlgumPapel(user.id, ["admin", "admin_master"]))) throw redirect({ to: "/acesso-negado" });
  },
  component: () => <Outlet />,
});