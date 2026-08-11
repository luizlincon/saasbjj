import { createFileRoute } from "@tanstack/react-router";
import { AppShell, PageHeader } from "@/components/layout/AppShell";
import { useAuth } from "@/hooks/useAuth";
import { ROLE_LABEL } from "@/lib/checkmat";

export const Route = createFileRoute("/_authenticated/perfil")({
  head: () => ({
    meta: [
      { title: "Minha conta — Progressive BJJ" },
      { name: "description", content: "Dados da sua conta na Progressive BJJ." },
      { property: "og:title", content: "Minha conta — Progressive BJJ" },
      { property: "og:description", content: "Dados da sua conta na Progressive BJJ." },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: PerfilPage,
});

function PerfilPage() {
  const { user, roles } = useAuth();
  return (
    <AppShell>
      <PageHeader title="Minha conta" description="Seus dados de acesso ao sistema." />
      <div className="max-w-lg space-y-4 rounded-lg border border-border bg-card p-6">
        <div>
          <p className="eyebrow text-muted-foreground">Nome</p>
          <p className="mt-1 text-sm">{user?.user_metadata?.["full_name"] ?? "—"}</p>
        </div>
        <div>
          <p className="eyebrow text-muted-foreground">E-mail</p>
          <p className="mt-1 text-sm">{user?.email}</p>
        </div>
        <div>
          <p className="eyebrow text-muted-foreground">Perfil de acesso</p>
          <p className="mt-1 text-sm">
            {roles.length ? roles.map((r) => ROLE_LABEL[r]).join(" · ") : "Aluno / Responsável"}
          </p>
        </div>
      </div>
    </AppShell>
  );
}
