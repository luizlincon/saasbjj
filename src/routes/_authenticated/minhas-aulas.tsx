import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { CalendarDays, Clock3, UserRound } from "lucide-react";
import { AppShell, EmptyState, PageHeader } from "@/components/layout/AppShell";
import { Skeleton } from "@/components/ui/skeleton";
import { useAuth } from "@/hooks/useAuth";
import { horario, proximaAula, rotuloProximaAula } from "@/lib/aulas-aluno";
import { WEEKDAYS } from "@/lib/checkmat";
import { dateBR } from "@/lib/format";
import { minhasAulasFn } from "@/services/aluno-area.functions";

export const Route = createFileRoute("/_authenticated/minhas-aulas")({
  head: () => ({
    meta: [
      { title: "Minhas aulas — FlowFight Academy" },
      { name: "description", content: "Suas turmas, horários e presenças na FlowFight Academy." },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: MinhasAulasPage,
});

/** "Seg · Qua" com o dia da data (`YYYY-MM-DD`) por extenso curto: "Seg, 02/12". */
function diaCurto(data: string): string {
  const d = new Date(`${data}T12:00:00`);
  if (Number.isNaN(d.getTime())) return dateBR(data);
  const nome = WEEKDAYS.find((w) => w.value === d.getDay())?.short ?? "";
  return `${nome}, ${dateBR(data).slice(0, 5)}`;
}

function MinhasAulasPage() {
  const { user } = useAuth();
  const buscar = useServerFn(minhasAulasFn);
  const [agora, setAgora] = useState(() => new Date());
  // A "próxima aula" acompanha o relógio com a página aberta.
  useEffect(() => {
    const t = window.setInterval(() => setAgora(new Date()), 60_000);
    return () => window.clearInterval(t);
  }, []);
  const { data, isPending, isError } = useQuery({
    queryKey: ["minhas-aulas", user?.id],
    enabled: !!user?.id,
    queryFn: () => buscar(),
  });

  return (
    <AppShell>
      <PageHeader title="Minhas aulas" description="Suas turmas, os horários e as últimas presenças registradas." />
      {isPending && !isError ? (
        <Skeleton className="h-48 w-full" />
      ) : isError ? (
        <EmptyState title="Não consegui carregar suas aulas" description="Atualize a página em instantes. Se continuar, fale com a recepção." />
      ) : !data?.length ? (
        <EmptyState title="Nenhum aluno vinculado" description="Sua conta ainda não está ligada a um aluno. Fale com a recepção." />
      ) : (
        <div className="space-y-6">
          {data.map((a) => {
            const proxima = proximaAula(a.turmas, agora);
            return (
              <section key={a.studentId} className="rounded-lg border border-border bg-card">
                <header className="flex flex-wrap items-center justify-between gap-3 border-b border-border px-5 py-4">
                  <h2 className="text-xl">{a.nome}</h2>
                  <p className="text-sm text-muted-foreground">
                    <span className="num font-semibold text-foreground">{a.presencasNoMes}</span> {a.presencasNoMes === 1 ? "presença" : "presenças"} neste mês
                  </p>
                </header>

                <div className="space-y-5 px-5 py-4">
                  {proxima && (
                    <div className="flex items-center gap-3 rounded-md border border-primary/30 bg-primary/5 p-4">
                      <Clock3 className="h-5 w-5 shrink-0 text-primary" aria-hidden />
                      <div>
                        <p className="eyebrow text-muted-foreground">Próxima aula</p>
                        <p className="text-sm font-semibold">
                          {rotuloProximaAula(proxima)} · {proxima.turma.name}
                        </p>
                      </div>
                    </div>
                  )}

                  <div>
                    <h3 className="eyebrow mb-2 text-muted-foreground">Turmas</h3>
                    {a.turmas.length === 0 ? (
                      <p className="text-sm text-muted-foreground">Você ainda não está em nenhuma turma. Fale com a recepção ou com o professor.</p>
                    ) : (
                      <ul className="grid gap-3 sm:grid-cols-2">
                        {a.turmas.map((t) => (
                          <li key={t.id} className="rounded-md border border-border bg-muted/20 p-4">
                            <p className="font-semibold">{t.name}</p>
                            <p className="mt-1 flex items-center gap-1.5 text-sm text-muted-foreground">
                              <CalendarDays className="h-4 w-4 shrink-0" aria-hidden />
                              {t.weekdays.length
                                ? WEEKDAYS.filter((w) => t.weekdays.includes(w.value))
                                    .map((w) => w.short)
                                    .join(" · ")
                                : "Dias a combinar"}{" "}
                              · {horario(t.start_time)}
                              {t.end_time ? `–${horario(t.end_time)}` : ""}
                            </p>
                            {t.professor && (
                              <p className="mt-1 flex items-center gap-1.5 text-sm text-muted-foreground">
                                <UserRound className="h-4 w-4 shrink-0" aria-hidden />
                                Prof. {t.professor}
                              </p>
                            )}
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>

                  <div>
                    <h3 className="eyebrow mb-2 text-muted-foreground">Últimas presenças</h3>
                    {a.presencas.length === 0 ? (
                      <p className="text-sm text-muted-foreground">Nenhuma presença registrada ainda. Use o “Cheguei!” no Início quando chegar à academia.</p>
                    ) : (
                      <ul className="divide-y divide-border rounded-md border border-border text-sm">
                        {a.presencas.map((p) => (
                          <li key={p.id} className="flex items-center justify-between gap-3 px-4 py-2">
                            <span className="num">{diaCurto(p.data)}</span>
                            <span className="truncate text-muted-foreground">{p.turma ?? "Aula"}</span>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                </div>
              </section>
            );
          })}
        </div>
      )}
    </AppShell>
  );
}
