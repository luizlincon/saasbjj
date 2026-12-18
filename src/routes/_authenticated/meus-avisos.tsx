import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { BellRing } from "lucide-react";
import { AppShell, EmptyState, PageHeader } from "@/components/layout/AppShell";
import { Skeleton } from "@/components/ui/skeleton";
import { useAuth } from "@/hooks/useAuth";
import { rotuloAvisoDoAluno } from "@/lib/avisos/rotulos";
import { brtParts } from "@/lib/brt";
import { dateBR } from "@/lib/format";
import { meusAvisosFn } from "@/services/aluno-area.functions";

export const Route = createFileRoute("/_authenticated/meus-avisos")({
  head: () => ({
    meta: [
      { title: "Meus avisos — FlowFight Academy" },
      { name: "description", content: "Os avisos que a FlowFight Academy enviou para você." },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: MeusAvisosPage,
});

function MeusAvisosPage() {
  const { user } = useAuth();
  const buscar = useServerFn(meusAvisosFn);
  const { data, isPending, isError } = useQuery({
    queryKey: ["meus-avisos", user?.id],
    enabled: !!user?.id,
    queryFn: () => buscar(),
  });

  return (
    <AppShell>
      <PageHeader title="Meus avisos" description="O que a academia enviou para você por WhatsApp ou e-mail nos últimos 60 dias." />
      {isPending && !isError ? (
        <Skeleton className="h-40 w-full" />
      ) : isError ? (
        <EmptyState title="Não consegui carregar seus avisos" description="Atualize a página em instantes. Se continuar, fale com a recepção." />
      ) : !data?.length ? (
        <EmptyState title="Nenhum aviso por aqui" description="Quando a academia enviar um lembrete ou recado, ele fica guardado nesta página." />
      ) : (
        <ul className="max-w-2xl space-y-3">
          {data.map((a) => (
            <li key={a.id} className="rounded-lg border border-border bg-card p-4">
              <div className="flex items-center gap-2 text-xs text-muted-foreground">
                <BellRing className="h-3.5 w-3.5" aria-hidden />
                <span className="font-semibold">{rotuloAvisoDoAluno(a.tipo)}</span>
                <span aria-hidden>·</span>
                <span>{dateBR(brtParts(new Date(a.em)).todayISO)}</span>
              </div>
              <p className="mt-2 whitespace-pre-line text-sm">{a.texto}</p>
            </li>
          ))}
        </ul>
      )}
    </AppShell>
  );
}
