import { createFileRoute, Outlet, redirect } from "@tanstack/react-router";
import { temAlgumPapel, usuarioDaBarreira } from "@/lib/guarda-de-rota";

/** Área de equipe (admin_master, admin ou professor). Alunos não entram. */
export const Route = createFileRoute("/_authenticated/_staff")({
  ssr: false,
  beforeLoad: async () => {
    const user = await usuarioDaBarreira();
    if (!user) throw redirect({ to: "/auth" });
    if (!(await temAlgumPapel(user.id, ["admin_master", "admin", "teacher"]))) throw redirect({ to: "/acesso-negado" });
  },
  component: () => <Outlet />,
});