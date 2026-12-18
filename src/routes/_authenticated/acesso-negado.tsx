import { createFileRoute, Link } from "@tanstack/react-router";
import { ShieldAlert } from "lucide-react";
import { AppShell, PageHeader } from "@/components/layout/AppShell";
import { Button } from "@/components/ui/button";
import { FRASES } from "@/lib/funnyMessages";

export const Route = createFileRoute("/_authenticated/acesso-negado")({
  head: () => ({
    meta: [
      { title: "Acesso negado — FlowFight Academy" },
      { name: "description", content: "Você não tem permissão para acessar esta área." },
      { property: "og:title", content: "Acesso negado — FlowFight Academy" },
      { property: "og:description", content: "Você não tem permissão para acessar esta área." },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: AcessoNegado,
});

function AcessoNegado() {
  return (
    <AppShell>
      <PageHeader title="Acesso negado" description="Esta área é restrita." />
      <div className="max-w-lg rounded-lg border border-border bg-card p-8">
        <ShieldAlert className="h-8 w-8 text-primary" />
        <p className="mt-4 text-sm text-muted-foreground">
          Seu perfil de acesso não permite abrir esta página. Se você acredita que isso é um
          engano, fale com a administração da academia.
        </p>
        <p className="mt-2 text-sm text-muted-foreground">{FRASES.semPermissao.frases[0]}</p>
        <p className="mt-4 text-[11px] text-muted-foreground/60">Código: 403</p>
        <Button asChild className="mt-6">
          <Link to="/painel">{FRASES.semPermissao.botao}</Link>
        </Button>
      </div>
    </AppShell>
  );
}
