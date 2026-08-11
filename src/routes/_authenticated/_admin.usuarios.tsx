import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { ShieldCheck, GraduationCap, UserRound } from "lucide-react";
import { AppShell, PageHeader, EmptyState } from "@/components/layout/AppShell";
import { Skeleton } from "@/components/ui/skeleton";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useState } from "react";
import { useAuth } from "@/hooks/useAuth";
import { listUsers, setUserRole } from "@/services/roles";
import { ROLE_LABEL, type AppRole } from "@/lib/checkmat";

export const Route = createFileRoute("/_authenticated/_admin/usuarios")({
  head: () => ({
    meta: [
      { title: "Usuários e permissões — Progressive BJJ" },
      { name: "description", content: "Conceda ou remova papéis de professor e aluno." },
      { property: "og:title", content: "Usuários e permissões — Progressive BJJ" },
      { property: "og:description", content: "Conceda ou remova papéis de professor e aluno." },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: UsuariosPage,
});

const MANAGEABLE: AppRole[] = ["admin_master", "admin", "teacher", "student"];
const ROLE_ICON = { 
  admin_master: ShieldCheck, 
  admin: ShieldCheck, 
  teacher: GraduationCap, 
  student: UserRound 
} as const;

function UsuariosPage() {
  const qc = useQueryClient();
  const { user } = useAuth();
  const [term, setTerm] = useState("");

  const { data, isLoading } = useQuery({
    queryKey: ["admin-users"],
    queryFn: listUsers,
  });

  const toggle = useMutation({
    mutationFn: ({ userId, role, enable }: { userId: string; role: AppRole; enable: boolean }) =>
      setUserRole(userId, role, enable),
    onSuccess: () => {
      toast.success("Permissões atualizadas.");
      void qc.invalidateQueries({ queryKey: ["admin-users"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const rows = (data ?? []).filter((u) => {
    const q = term.trim().toLowerCase();
    if (!q) return true;
    return `${u.full_name ?? ""} ${u.email ?? ""}`.toLowerCase().includes(q);
  });

  return (
    <AppShell>
      <PageHeader
        title="Usuários e permissões"
        description="Somente administradores alteram papéis. Ninguém altera o próprio."
      />

      <Input
        placeholder="Buscar por nome ou e-mail"
        value={term}
        onChange={(e) => setTerm(e.target.value)}
        className="mb-5 max-w-sm"
      />

      {isLoading ? (
        <Skeleton className="h-64 w-full" />
      ) : rows.length ? (
        <ul className="divide-y divide-border rounded-lg border border-border bg-card">
          {rows.map((u) => {
            const isSelf = u.user_id === user?.id;
            const roles = (u.roles ?? []) as AppRole[];
            return (
              <li key={u.user_id} className="flex flex-wrap items-center gap-3 px-5 py-4">
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium">{u.full_name || "Sem nome"}</p>
                  <p className="truncate text-xs text-muted-foreground">{u.email}</p>
                </div>
                <div className="flex flex-wrap gap-2">
                  {MANAGEABLE.map((role) => {
                    const on = roles.includes(role);
                    const Icon = ROLE_ICON[role];
                    return (
                      <Button
                        key={role}
                        size="sm"
                        variant={on ? "default" : "outline"}
                        disabled={isSelf || toggle.isPending}
                        onClick={() =>
                          toggle.mutate({ userId: u.user_id, role, enable: !on })
                        }
                      >
                        <Icon className="mr-1.5 h-3.5 w-3.5" />
                        {ROLE_LABEL[role]}
                      </Button>
                    );
                  })}
                </div>
                {isSelf && (
                  <span className="eyebrow w-full text-muted-foreground">
                    Você não pode alterar o próprio papel.
                  </span>
                )}
              </li>
            );
          })}
        </ul>
      ) : (
        <EmptyState title="Nenhum usuário encontrado" />
      )}
    </AppShell>
  );
}
