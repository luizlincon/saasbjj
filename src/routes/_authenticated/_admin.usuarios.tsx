import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { ShieldCheck, GraduationCap, UserRound, Shield } from "lucide-react";
import { AppShell, PageHeader, EmptyState } from "@/components/layout/AppShell";
import { Skeleton } from "@/components/ui/skeleton";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useState } from "react";
import { useAuth } from "@/hooks/useAuth";
import { listUsers, setUserRole } from "@/services/roles";
import { ROLE_LABEL, type AppRole } from "@/lib/checkmat";
import { dateBR } from "@/lib/format";

export const Route = createFileRoute("/_authenticated/_admin/usuarios")({
  head: () => ({
    meta: [
      { title: "Usuários e permissões — Progressive BJJ" },
      { name: "description", content: "Gerencie papéis e acessos administrativos." },
      { property: "og:title", content: "Usuários e permissões — Progressive BJJ" },
      { property: "og:description", content: "Gerencie papéis e acessos administrativos." },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: UsuariosPage,
});

const ROLE_ICON = { 
  admin_master: Shield, 
  admin: ShieldCheck, 
  teacher: GraduationCap, 
  student: UserRound 
} as const;

function UsuariosPage() {
  const qc = useQueryClient();
  const { user, isAdminMaster } = useAuth();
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
        description={isAdminMaster ? "Controle total sobre administradores e professores." : "Gerencie professores e alunos."}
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
        <div className="rounded-lg border border-border bg-card overflow-hidden">
          <table className="w-full text-sm text-left">
            <thead className="bg-muted/50 text-xs eyebrow border-b border-border">
              <tr>
                <th className="px-5 py-3 font-semibold">Usuário</th>
                <th className="px-5 py-3 font-semibold">Roles</th>
                <th className="px-5 py-3 font-semibold">Criado em</th>
                <th className="px-5 py-3 font-semibold text-right">Ações</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {rows.map((u) => {
                const isSelf = u.user_id === user?.id;
                const roles = (u.roles ?? []) as AppRole[];
                const hasMaster = roles.includes("admin_master");
                
                // Admin comum não pode gerenciar Admin Master
                const canManageUser = isAdminMaster || !hasMaster;

                return (
                  <tr key={u.user_id} className="hover:bg-muted/30 transition-colors">
                    <td className="px-5 py-4">
                      <div className="min-w-0">
                        <p className="truncate font-medium">{u.full_name || "Sem nome"}</p>
                        <p className="truncate text-xs text-muted-foreground">{u.email}</p>
                      </div>
                    </td>
                    <td className="px-5 py-4">
                      <div className="flex flex-wrap gap-2">
                        {roles.map((r) => {
                           const Icon = ROLE_ICON[r];
                           return (
                             <span key={r} className="inline-flex items-center gap-1 rounded bg-muted px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider">
                               <Icon className="h-3 w-3" />
                               {ROLE_LABEL[r]}
                             </span>
                           );
                        })}
                      </div>
                    </td>
                    <td className="px-5 py-4 text-xs text-muted-foreground">
                      {dateBR(u.created_at)}
                    </td>
                    <td className="px-5 py-4 text-right">
                      <div className="flex justify-end gap-2">
                        {(["admin_master", "admin", "teacher", "student"] as AppRole[]).map((role) => {
                          const on = roles.includes(role);
                          
                          // Restrições de gerenciamento:
                          // 1. Ninguém gerencia a si mesmo
                          // 2. Apenas Admin Master gerencia outros Admin Master
                          // 3. Apenas Admin Master pode atribuir/remover Admin Master
                          let canToggle = !isSelf && canManageUser;
                          if (role === "admin_master" && !isAdminMaster) {
                            canToggle = false;
                          }

                          if (!canToggle && !on) return null;

                          return (
                            <Button
                              key={role}
                              size="sm"
                              variant={on ? "default" : "outline"}
                              disabled={!canToggle || toggle.isPending}
                              onClick={() => toggle.mutate({ userId: u.user_id, role, enable: !on })}
                              className="h-7 px-2 text-[10px]"
                            >
                              {on ? "Remover" : "Add"} {ROLE_LABEL[role].split(" ")[0]}
                            </Button>
                          );
                        })}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : (
        <EmptyState title="Nenhum usuário encontrado" />
      )}
    </AppShell>
  );
}