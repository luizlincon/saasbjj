import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useState } from "react";
import { AppShell, EmptyState, PageHeader } from "@/components/layout/AppShell";
import { AcompanharAluno } from "@/components/quest/AcompanharAluno";
import { ControleDeSom } from "@/components/quest/ControleDeSom";
import { PainelDoJogador } from "@/components/quest/PainelDoJogador";
import { ProntosParaAvaliar } from "@/components/quest/ProntosParaAvaliar";
import { Skeleton } from "@/components/ui/skeleton";
import { useAuth } from "@/hooks/useAuth";
import { questDoUsuarioFn } from "@/services/checkmat-quest.functions";

export const Route = createFileRoute("/_authenticated/checkmat-quest")({
  head: () => ({
    meta: [
      { title: "FlowFight Quest — FlowFight Academy" },
      { name: "description", content: "FlowFight Quest: a sua jornada na FlowFight Academy, com GÁS, níveis e o gorila Frenzy." },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: CheckmatQuestPage,
});

function CheckmatQuestPage() {
  const { user } = useAuth();
  const buscar = useServerFn(questDoUsuarioFn);
  const [escolhido, setEscolhido] = useState<string | null>(null);

  const { data, isPending, isError } = useQuery({
    queryKey: ["checkmat-quest", user?.id],
    enabled: !!user?.id,
    queryFn: () => buscar(),
    refetchInterval: 120_000,
  });

  const aluno = data?.alunos.find((a) => a.studentId === escolhido) ?? data?.alunos[0];
  const varios = (data?.alunos.length ?? 0) > 1;

  return (
    <AppShell>
      <PageHeader title="FlowFight Quest" description="Treine, junte GÁS e evolua com o Frenzy. Sua evolução no jogo acompanha a sua evolução no Jiu-Jitsu." action={<ControleDeSom />} />
      {(data?.perfil === "professor" || data?.perfil === "administrador") && (
        <>
          <AcompanharAluno />
          <ProntosParaAvaliar />
        </>
      )}
      {isPending && !isError ? (
        <Skeleton className="h-96 w-full" />
      ) : isError ? (
        <EmptyState title="Não consegui carregar o FlowFight Quest" description="Atualize a página em instantes. Se continuar, fale com a recepção." />
      ) : !aluno ? (
        <EmptyState
          title={data?.perfil === "professor" || data?.perfil === "administrador" ? "Perfil da equipe" : "Nenhum aluno vinculado"}
          description={
            data?.perfil === "professor" || data?.perfil === "administrador"
              ? "O FlowFight Quest é a experiência de jogo dos alunos. Use o painel acima para acompanhar os alunos; a configuração do jogo fica em FlowFight Quest (administração)."
              : "Sua conta ainda não está ligada a um aluno. Fale com a recepção."
          }
        />
      ) : (
        <>
          {varios && (
            <div className="mb-4 inline-flex max-w-full flex-wrap rounded-lg bg-muted p-1" role="tablist" aria-label="Aluno">
              {data!.alunos.map((a) => (
                <button
                  key={a.studentId}
                  type="button"
                  role="tab"
                  aria-selected={a.studentId === aluno.studentId}
                  onClick={() => setEscolhido(a.studentId)}
                  className={`min-h-11 rounded-md px-4 py-2 text-sm md:min-h-9 md:px-3 md:py-1.5 ${a.studentId === aluno.studentId ? "bg-background font-semibold shadow-sm" : "text-muted-foreground"}`}
                >
                  {a.nome.split(" ")[0]}
                </button>
              ))}
            </div>
          )}
          <PainelDoJogador aluno={aluno} mostrarNome={varios} parametros={data?.parametros} />
        </>
      )}
    </AppShell>
  );
}
