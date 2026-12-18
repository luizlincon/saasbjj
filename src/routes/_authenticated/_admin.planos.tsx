import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { Pencil, Plus, TrendingUp } from "lucide-react";
import { AppShell, PageHeader, EmptyState } from "@/components/layout/AppShell";
import { supabase } from "@/integrations/supabase/client";
import { CYCLE_LABEL, type BillingCycle } from "@/lib/checkmat";
import { money } from "@/lib/format";
import { Skeleton } from "@/components/ui/skeleton";
import { Button } from "@/components/ui/button";
import { PlanoDialog, type PlanoEditavel } from "@/components/planos/PlanoDialog";
import { ReajusteDialog } from "@/components/planos/ReajusteDialog";

export const Route = createFileRoute("/_authenticated/_admin/planos")({
  head: () => ({
    meta: [
      { title: "Planos — FlowFight Academy" },
      { name: "description", content: "Planos e tabela de preços da academia." },
      { property: "og:title", content: "Planos — FlowFight Academy" },
      { property: "og:description", content: "Planos e tabela de preços da academia." },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: PlanosPage,
});

function PlanosPage() {
  const [editando, setEditando] = useState<PlanoEditavel | null>(null);
  const [novo, setNovo] = useState(false);
  const [reajustando, setReajustando] = useState(false);
  const { data, isLoading } = useQuery({
    queryKey: ["plans-admin"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("plans")
        .select(
          "id, code, name, description, weekly_frequency, unlimited, features, active, sort_order, plan_prices(id, cycle, months, monthly_amount, total_amount, active)",
        )
        .order("sort_order");
      if (error) throw error;
      return data;
    },
  });

  return (
    <AppShell>
      <PageHeader
        title="Planos"
        description="Tabela oficial de preços da FlowFight."
        action={
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" onClick={() => setReajustando(true)} disabled={!data?.length}>
              <TrendingUp className="mr-2 h-4 w-4" /> Reajustar valores
            </Button>
            <Button onClick={() => setNovo(true)}>
              <Plus className="mr-2 h-4 w-4" /> Novo plano
            </Button>
          </div>
        }
      />

      {isLoading ? (
        <Skeleton className="h-64 w-full" />
      ) : data?.length ? (
        <div className="grid gap-5 lg:grid-cols-3">
          {data.map((p) => (
            <article key={p.id} className="flex flex-col rounded-lg border border-border bg-card p-6">
              <div className="flex items-start justify-between gap-2">
                <p className="eyebrow text-primary">
                  {p.unlimited ? "Ilimitado" : `${p.weekly_frequency}x por semana`}
                  {!p.active && <span className="ml-2 text-muted-foreground">· inativo</span>}
                </p>
                <Button size="icon" variant="ghost" title="Editar plano" onClick={() => setEditando(p as unknown as PlanoEditavel)}>
                  <Pencil className="h-4 w-4" />
                </Button>
              </div>
              <h2 className="mt-2 font-display text-2xl">{p.name}</h2>
              <p className="mt-2 text-sm text-muted-foreground">{p.description}</p>

              <ul className="mt-5 space-y-2 border-t border-border pt-4">
                {[...p.plan_prices]
                  .filter((price) => price.active)
                  .sort((a, b) => a.months - b.months)
                  .map((price) => (
                    <li key={price.id} className="flex items-center justify-between text-sm">
                      <span className="text-muted-foreground">
                        {CYCLE_LABEL[price.cycle as BillingCycle]}
                      </span>
                      <span className="num">
                        {money(price.monthly_amount)}
                        <span className="text-xs text-muted-foreground">/mês</span>
                      </span>
                    </li>
                  ))}
              </ul>

              <ul className="mt-5 flex-1 space-y-2">
                {p.features.map((f) => (
                  <li key={f} className="flex gap-2 text-sm">
                    <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-primary" />
                    {f}
                  </li>
                ))}
              </ul>
            </article>
          ))}
        </div>
      ) : (
        <EmptyState title="Nenhum plano cadastrado" />
      )}

      <PlanoDialog aberto={novo} onFechar={() => setNovo(false)} plano={null} proximaOrdem={(data?.length ?? 0) + 1} />
      <PlanoDialog aberto={!!editando} onFechar={() => setEditando(null)} plano={editando} proximaOrdem={0} />
      <ReajusteDialog
        aberto={reajustando}
        onFechar={() => setReajustando(false)}
        planos={(data ?? []).filter((p) => p.active).map((p) => ({ id: p.id, name: p.name }))}
      />
    </AppShell>
  );
}
