import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { AppShell, EmptyState, PageHeader } from "@/components/layout/AppShell";
import { StatusPill } from "@/components/StatusPill";
import { Skeleton } from "@/components/ui/skeleton";
import { brl, ROTULO_DE_STATUS, TOM_DE_STATUS } from "@/lib/saas-painel";
import { painelSaasFn } from "@/services/saas-painel.functions";

export const Route = createFileRoute("/_authenticated/saas")({
  head: () => ({ meta: [{ title: "SaaS — FlowFight Academy" }, { name: "robots", content: "noindex" }] }),
  component: SaasPage,
});

function Numero({ rotulo, valor }: { rotulo: string; valor: string }) {
  return (
    <div className="rounded-xl border border-border bg-card p-4">
      <p className="eyebrow text-muted-foreground">{rotulo}</p>
      <p className="num mt-2 text-2xl font-bold">{valor}</p>
    </div>
  );
}

function SaasPage() {
  const painel = useServerFn(painelSaasFn);
  const { data, isLoading, error } = useQuery({ queryKey: ["painel-saas"], queryFn: () => painel(), retry: false });

  return (
    <AppShell>
      <PageHeader title="Plataforma" description="Todas as academias, planos e receita recorrente." />
      {isLoading && <Skeleton className="h-48 w-full" />}
      {error && <EmptyState title="Acesso restrito" description="Esta tela é só do dono da plataforma." />}
      {data && (
        <div className="space-y-8">
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <Numero rotulo="Receita mensal (MRR)" valor={brl(data.resumo.mrrCentavos)} />
            <Numero rotulo="Receita em risco" valor={brl(data.resumo.emRiscoCentavos)} />
            <Numero rotulo="Academias" valor={String(data.resumo.total)} />
            <Numero rotulo="Alunos no total" valor={String(data.resumo.alunosTotal)} />
          </div>

          <div className="flex flex-wrap gap-2">
            {(Object.keys(data.resumo.porStatus) as (keyof typeof data.resumo.porStatus)[]).map((s) => (
              <StatusPill key={s} tone={TOM_DE_STATUS[s]}>
                {ROTULO_DE_STATUS[s]}: {data.resumo.porStatus[s]}
              </StatusPill>
            ))}
          </div>

          <div className="overflow-x-auto rounded-xl border border-border bg-card">
            <table className="w-full text-sm">
              <thead className="text-left text-muted-foreground">
                <tr>
                  <th className="px-4 py-3">Academia</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Plano</th>
                  <th className="px-4 py-3 text-right">Alunos</th>
                  <th className="px-4 py-3">Criada em</th>
                </tr>
              </thead>
              <tbody>
                {data.linhas.map((l) => (
                  <tr key={l.id} className="border-t border-border">
                    <td className="px-4 py-3">
                      <p className="font-semibold">{l.nome}</p>
                      <p className="text-xs text-muted-foreground">{l.slug}</p>
                    </td>
                    <td className="px-4 py-3">
                      <StatusPill tone={TOM_DE_STATUS[l.status]}>{ROTULO_DE_STATUS[l.status]}</StatusPill>
                    </td>
                    <td className="px-4 py-3">{l.planoNome ? `${l.planoNome} · ${brl(l.precoCentavos ?? 0)}` : l.status === "ativa" ? "Cortesia" : "—"}</td>
                    <td className="num px-4 py-3 text-right">
                      {l.alunos}
                      {l.limiteAlunos ? ` / ${l.limiteAlunos}` : ""}
                    </td>
                    <td className="px-4 py-3">{new Date(l.criadaEm).toLocaleDateString("pt-BR")}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </AppShell>
  );
}
