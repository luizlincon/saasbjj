import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { Pencil, Plus } from "lucide-react";
import { AppShell, PageHeader, EmptyState } from "@/components/layout/AppShell";
import { StatusPill, type Tone } from "@/components/StatusPill";
import { GrupoDialog, type GrupoLinha } from "@/components/consorcio/GrupoDialog";
import { Skeleton } from "@/components/ui/skeleton";
import { Button } from "@/components/ui/button";
import { supabase } from "@/integrations/supabase/client";
import { dateBR, money } from "@/lib/format";
import { NOME_MODULO, ROTULO_SITUACAO_GRUPO, type SituacaoGrupo } from "@/lib/consorcio/regras";

export const Route = createFileRoute("/_authenticated/_admin/consorcio/grupos")({
  head: () => ({
    meta: [
      { title: `Grupos — ${NOME_MODULO}` },
      { name: "description", content: "Grupos do consórcio de kimonos." },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: GruposPage,
});

const TOM: Record<SituacaoGrupo, Tone> = {
  em_formacao: "muted",
  aguardando_aprovacao: "warning",
  ativo: "success",
  suspenso: "danger",
  encerrado: "muted",
};

type GrupoComContagem = GrupoLinha & { consortium_members: { count: number }[] };

function GruposPage() {
  const [editando, setEditando] = useState<GrupoComContagem | null>(null);
  const [novo, setNovo] = useState(false);
  const { data, isLoading } = useQuery({
    queryKey: ["consorcio-grupos"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("consortium_groups")
        .select("*, consortium_members(count)")
        .order("created_at", { ascending: false });
      if (error) throw error;
      return data as unknown as GrupoComContagem[];
    },
  });

  const membros = (g: GrupoComContagem) => g.consortium_members?.[0]?.count ?? 0;

  return (
    <AppShell>
      <PageHeader
        title="Grupos"
        description={`${NOME_MODULO}: cada grupo reúne participantes em torno do mesmo produto, valor e prazo.`}
        action={
          <Button onClick={() => setNovo(true)}>
            <Plus className="mr-2 h-4 w-4" /> Novo grupo
          </Button>
        }
      />

      {isLoading ? (
        <div className="grid gap-4 md:grid-cols-2">
          <Skeleton className="h-40" />
          <Skeleton className="h-40" />
        </div>
      ) : !data?.length ? (
        <EmptyState
          title="Nenhum grupo ainda"
          description="Crie o primeiro grupo: o padrão já vem com kimono de R$ 450, taxa de 10% e 10 parcelas."
          action={
            <Button onClick={() => setNovo(true)}>
              <Plus className="mr-2 h-4 w-4" /> Novo grupo
            </Button>
          }
        />
      ) : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {data.map((g) => (
            <article key={g.id} className="rounded-xl border border-border bg-card p-5 shadow-sm">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="num text-xs text-muted-foreground">{g.code}</p>
                  <h2 className="truncate font-display text-lg text-foreground">{g.name}</h2>
                  <p className="text-sm text-muted-foreground">
                    {g.product_name} · {g.unit}
                  </p>
                </div>
                <StatusPill tone={TOM[g.status]}>{ROTULO_SITUACAO_GRUPO[g.status]}</StatusPill>
              </div>

              <dl className="mt-4 grid grid-cols-2 gap-x-4 gap-y-2 text-sm">
                <div>
                  <dt className="text-xs text-muted-foreground">Cotas ativas</dt>
                  <dd className="num font-semibold">
                    {membros(g)}
                    {g.max_members === null ? " · ilimitadas" : ` / ${g.max_members}`}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-muted-foreground">Parcela</dt>
                  <dd className="num font-semibold">
                    {g.installments_count}× {money(g.installment_amount)}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-muted-foreground">Total por participante</dt>
                  <dd className="num font-semibold">{money(g.total_amount)}</dd>
                </div>
                <div>
                  <dt className="text-xs text-muted-foreground">Período</dt>
                  <dd className="font-semibold">
                    {dateBR(g.start_date)} → {g.end_date ? dateBR(g.end_date) : "—"}
                  </dd>
                </div>
              </dl>

              <Button variant="outline" size="sm" className="mt-4" onClick={() => setEditando(g)}>
                <Pencil className="mr-2 h-3.5 w-3.5" /> Editar
              </Button>
            </article>
          ))}
        </div>
      )}

      <GrupoDialog
        aberto={novo || !!editando}
        onFechar={() => {
          setNovo(false);
          setEditando(null);
        }}
        grupo={editando}
        participantes={editando ? membros(editando) : 0}
        proximaSequencia={(data?.length ?? 0) + 1}
      />
    </AppShell>
  );
}
