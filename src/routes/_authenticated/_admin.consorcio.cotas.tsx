import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { AppShell, PageHeader, EmptyState } from "@/components/layout/AppShell";
import { ParticipanteDialog, type GrupoParaAdesao } from "@/components/consorcio/ParticipanteDialog";
import { INATIVO, useGruposParaAdesao, useMembrosConsorcio } from "@/components/consorcio/dados";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";
import { NOME_MODULO } from "@/lib/consorcio/regras";

export const Route = createFileRoute("/_authenticated/_admin/consorcio/cotas")({
  head: () => ({
    meta: [
      { title: `Cotas — ${NOME_MODULO}` },
      { name: "description", content: "Mapa de cotas de cada grupo." },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: CotasPage,
});

function CotasPage() {
  const { data: membros, isLoading } = useMembrosConsorcio();
  const { data: grupos } = useGruposParaAdesao(membros);
  const [adesao, setAdesao] = useState<string | null>(null);

  const ativos = (grupoId: string) => (membros ?? []).filter((m) => m.group_id === grupoId && !INATIVO.includes(m.status));

  return (
    <AppShell>
      <PageHeader title="Cotas" description="Mapa das cotas de cada grupo: quem ocupa e quais estão livres. Toque numa cota livre para adicionar alguém." />

      {isLoading ? (
        <Skeleton className="h-48" />
      ) : !grupos?.length ? (
        <EmptyState title="Nenhum grupo ainda" description="Crie um grupo em Grupos para ver as cotas." />
      ) : (
        <div className="space-y-8">
          {grupos.map((g: GrupoParaAdesao) => {
            const ocupantes = ativos(g.id);
            const porCota = new Map(ocupantes.map((m) => [m.quota_number, m]));
            const aceita = g.status !== "encerrado" && g.status !== "suspenso";
            return (
              <section key={g.id}>
                <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
                  <h2 className="font-display text-lg">
                    <span className="num mr-2 text-sm text-muted-foreground">{g.code}</span>
                    {g.name}
                  </h2>
                  <p className="text-sm text-muted-foreground">
                    {g.max_members === null ? `${ocupantes.length} cotas (ilimitadas)` : `${ocupantes.length} de ${g.max_members} cotas ocupadas`}
                  </p>
                </div>
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
                  {Array.from({ length: g.max_members ?? Math.max(...ocupantes.map((m) => m.quota_number), 0) + 1 }, (_, i) => i + 1).map((n) => {
                    const m = porCota.get(n);
                    return m ? (
                      <div key={n} className="rounded-xl border border-success/40 bg-success/10 p-3">
                        <p className="num text-xs text-muted-foreground">Cota {n}</p>
                        <p className="truncate text-sm font-semibold">{m.students?.full_name}</p>
                        <p className="truncate text-xs text-muted-foreground">
                          {[m.kimono_size, m.kimono_color].filter(Boolean).join(" · ") || "sem tamanho"}
                        </p>
                      </div>
                    ) : (
                      <button
                        key={n}
                        type="button"
                        disabled={!aceita}
                        onClick={() => setAdesao(g.id)}
                        className={cn(
                          "rounded-xl border border-dashed border-border p-3 text-left transition-colors",
                          aceita ? "hover:border-accent hover:bg-muted/30" : "opacity-50",
                        )}
                      >
                        <p className="num text-xs text-muted-foreground">Cota {n}</p>
                        <p className="text-sm text-muted-foreground">{g.max_members === null ? "Nova cota" : "Livre"}</p>
                      </button>
                    );
                  })}
                </div>
              </section>
            );
          })}
        </div>
      )}

      <ParticipanteDialog
        aberto={!!adesao}
        onFechar={() => setAdesao(null)}
        grupos={grupos ?? []}
        participante={null}
        grupoInicial={adesao ?? undefined}
      />
    </AppShell>
  );
}
