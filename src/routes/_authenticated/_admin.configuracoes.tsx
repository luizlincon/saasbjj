import { createFileRoute, Outlet, redirect } from "@tanstack/react-router";
import { useAuth } from "@/hooks/useAuth";

export const Route = createFileRoute("/_authenticated/_admin/configuracoes/layout")({
  component: AdminMasterLayout,
});

function AdminMasterLayout() {
  const { isAdminMaster, loading } = useAuth();

  if (loading) return null;

  if (!isAdminMaster) {
    throw redirect({ to: "/_authenticated/acesso-negado" });
  }

  return <Outlet />;
}