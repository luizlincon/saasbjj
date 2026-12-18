import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { AppShell, EmptyState, PageHeader } from "@/components/layout/AppShell";
import { StatusPill, type Tone } from "@/components/StatusPill";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { diaTexto } from "@/lib/experimental";
import { atualizarExperimentalFn, listarExperimentaisFn } from "@/services/experimental.functions";

export const Route = createFileRoute("/_authenticated/_staff/experimentais")({
  head: () => ({
    meta: [
      { title: "Aulas experimentais — FlowFight Academy" },
      { name: "description", content: "Agenda das aulas experimentais." },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: ExperimentaisPage,
});

const ROTULO: Record<string, string> = { agendada: "Agendada", compareceu: "Compareceu", faltou: "Faltou", cancelada: "Cancelada", matriculou: "Matriculou" };
const TOM: Record<string, Tone> = { agendada: "warning", compareceu: "success", faltou: "danger", cancelada: "muted", matriculou: "success" };

function ExperimentaisPage() {
  const qc = useQueryClient();
  const listar = useServerFn(listarExperimentaisFn);
  const atualizar = useServerFn(atualizarExperimentalFn);
  const { data, isLoading } = useQuery({ queryKey: ["experimentais"], queryFn: () => listar(), refetchInterval: 60_000 });

  const mudar = useMutation({
    mutationFn: (v: { id: string; status: "compareceu" | "faltou" | "cancelada" | "matriculou" }) => atualizar({ data: v }),
    onSuccess: () => void qc.invalidateQueries({ queryKey: ["experimentais"] }),
    onError: (e: Error) => toast.error(e.message),
  });

  const aulas = data?.aulas ?? [];
  const proximas = aulas.filter((a) => a.data >= (data?.hoje ?? "") && a.status === "agendada");
  const passadas = aulas.filter((a) => !(a.data >= (data?.hoje ?? "") && a.status === "agendada")).reverse();

  const Linha = ({ a }: { a: (typeof aulas)[number] }) => (
    <li className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-card p-4">
      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-medium">{a.aluno}</span>
          {a.kids && <StatusPill tone="muted">Kids{a.idade ? ` · ${a.idade} anos` : ""}</StatusPill>}
          <StatusPill tone={TOM[a.status] ?? "muted"}>{ROTULO[a.status] ?? a.status}</StatusPill>
        </div>
        <p className="mt-1 text-sm text-muted-foreground">
          {a.turma} · {diaTexto(a.data)} às {a.hora}
        </p>
        <p className="text-xs text-muted-foreground">
          {a.contato !== a.aluno ? `Responsável: ${a.contato} · ` : ""}
          {a.telefone}
          {a.email ? ` · ${a.email}` : ""}
        </p>
      </div>
      {(a.status === "agendada" || a.status === "compareceu" || a.status === "faltou") && (
        <div className="flex flex-wrap gap-2">
          {a.status === "agendada" && (
            <>
              <Button size="sm" onClick={() => mudar.mutate({ id: a.id, status: "compareceu" })} disabled={mudar.isPending}>Compareceu</Button>
              <Button size="sm" variant="outline" onClick={() => mudar.mutate({ id: a.id, status: "faltou" })} disabled={mudar.isPending}>Faltou</Button>
              <Button size="sm" variant="ghost" onClick={() => window.confirm("Cancelar esta aula experimental? Os avisos pendentes serão cancelados.") && mudar.mutate({ id: a.id, status: "cancelada" })} disabled={mudar.isPending}>Cancelar</Button>
            </>
          )}
        </div>
      )}
    </li>
  );

  return (
    <AppShell>
      <PageHeader title="Aulas experimentais" description="Quem agendou pelo site. O aluno e o professor recebem a confirmação no WhatsApp, e o aluno recebe o lembrete 1 hora antes e o convite para se matricular no dia seguinte." />
      {isLoading ? (
        <Skeleton className="h-40" />
      ) : aulas.length === 0 ? (
        <EmptyState title="Nenhuma aula experimental" description="Quando alguém agendar pelo site, aparece aqui." />
      ) : (
        <div className="space-y-8">
          <section>
            <h2 className="mb-3 font-display text-lg">Próximas</h2>
            {proximas.length ? <ul className="space-y-3">{proximas.map((a) => <Linha key={a.id} a={a} />)}</ul> : <p className="text-sm text-muted-foreground">Nenhuma aula marcada para os próximos dias.</p>}
          </section>
          {passadas.length > 0 && (
            <section>
              <h2 className="mb-3 font-display text-lg">Anteriores</h2>
              <ul className="space-y-3">{passadas.map((a) => <Linha key={a.id} a={a} />)}</ul>
            </section>
          )}
        </div>
      )}
    </AppShell>
  );
}
