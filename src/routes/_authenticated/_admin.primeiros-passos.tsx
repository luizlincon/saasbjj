import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { CheckCircle2, Circle } from "lucide-react";
import { AppShell, EmptyState, PageHeader } from "@/components/layout/AppShell";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { progressoDoOnboardingFn } from "@/services/onboarding.functions";

export const Route = createFileRoute("/_authenticated/_admin/primeiros-passos")({
  head: () => ({ meta: [{ title: "Primeiros passos — FlowFight Academy" }, { name: "robots", content: "noindex" }] }),
  component: PrimeirosPassos,
});

function PrimeirosPassos() {
  const buscar = useServerFn(progressoDoOnboardingFn);
  const { data, isLoading, error } = useQuery({ queryKey: ["onboarding", "completo"], queryFn: () => buscar({ data: { incluirWhatsApp: true } }), retry: false });
  const p = data?.progresso;

  return (
    <AppShell>
      <PageHeader title="Primeiros passos" description="Deixe a academia pronta para receber alunos. Cada passo leva para a tela certa." />
      {isLoading ? (
        <Skeleton className="h-64 w-full" />
      ) : error || !p ? (
        <EmptyState title="Não foi possível carregar" description="Tente de novo em instantes." />
      ) : (
        <div className="max-w-2xl space-y-4">
          <div>
            <div className="mb-1 flex justify-between text-sm">
              <span>{p.essencialConcluido ? "O essencial está pronto." : `Faltam ${p.obrigatoriosFaltando} passos essenciais.`}</span>
              <span className="tabular-nums text-muted-foreground">{p.feitos}/{p.total}</span>
            </div>
            <div className="h-2 overflow-hidden rounded-full bg-muted" role="progressbar" aria-valuenow={p.feitos} aria-valuemin={0} aria-valuemax={p.total}>
              <div className="h-full bg-primary transition-all" style={{ width: `${(p.feitos / p.total) * 100}%` }} />
            </div>
          </div>
          <ol className="space-y-3">
            {p.passos.map((passo) => (
              <li key={passo.id} className="flex items-start gap-3 rounded-lg border bg-card p-4">
                {passo.feito ? <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-success" aria-label="Feito" /> : <Circle className="mt-0.5 h-5 w-5 shrink-0 text-muted-foreground" aria-label="Pendente" />}
                <div className="min-w-0 flex-1">
                  <p className="font-semibold">
                    {passo.titulo}
                    {passo.opcional && <span className="ml-2 text-xs font-normal text-muted-foreground">opcional</span>}
                  </p>
                  <p className="text-sm text-muted-foreground">{passo.descricao}</p>
                </div>
                {!passo.feito && (
                  <Button asChild size="sm" variant={passo === p.proximo ? "default" : "outline"}>
                    <Link to={passo.rota}>Abrir</Link>
                  </Button>
                )}
              </li>
            ))}
          </ol>
        </div>
      )}
    </AppShell>
  );
}
