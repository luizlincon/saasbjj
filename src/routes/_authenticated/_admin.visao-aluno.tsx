import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useEffect, useState } from "react";
import { Eye, Search } from "lucide-react";
import { AppShell, EmptyState, PageHeader } from "@/components/layout/AppShell";
import { CartoesDoAluno } from "@/components/painel/CartoesDoAluno";
import { StatusPill } from "@/components/StatusPill";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { useAuth } from "@/hooks/useAuth";
import { STUDENT_STATUS } from "@/lib/checkmat";
import { buscarAlunosParaVisaoFn, visaoDoAlunoFn } from "@/services/visao-aluno.functions";

export const Route = createFileRoute("/_authenticated/_admin/visao-aluno")({
  validateSearch: (s: Record<string, unknown>): { aluno?: string } => {
    const a = s["aluno"];
    return typeof a === "string" && /^[0-9a-f-]{36}$/i.test(a) ? { aluno: a } : {};
  },
  head: () => ({
    meta: [{ title: "Visão do aluno — Progressive BJJ" }, { name: "robots", content: "noindex" }],
  }),
  component: VisaoDoAlunoPage,
});

function VisaoDoAlunoPage() {
  const { isAdminMaster, loading } = useAuth();
  return (
    <AppShell>
      {loading ? (
        <Skeleton className="h-48 w-full" />
      ) : isAdminMaster ? (
        <Conteudo />
      ) : (
        <EmptyState title="Acesso restrito" description="A visão do aluno é só do Admin master." />
      )}
    </AppShell>
  );
}

function Conteudo() {
  const { aluno } = Route.useSearch();
  const navigate = useNavigate({ from: Route.fullPath });
  const buscarFn = useServerFn(buscarAlunosParaVisaoFn);
  const visaoFn = useServerFn(visaoDoAlunoFn);

  const [busca, setBusca] = useState("");
  const [termo, setTermo] = useState("");
  // Espera o dedo parar: uma consulta por tecla sobrecarrega à toa.
  useEffect(() => {
    const t = setTimeout(() => setTermo(busca), 300);
    return () => clearTimeout(t);
  }, [busca]);

  const lista = useQuery({ queryKey: ["visao-aluno-lista", termo], queryFn: () => buscarFn({ data: { busca: termo } }) });
  const visao = useQuery({
    queryKey: ["visao-aluno", aluno],
    enabled: !!aluno,
    queryFn: () => visaoFn({ data: { studentId: aluno! } }),
  });

  return (
    <>
      <PageHeader title="Visão do aluno" description="Veja a tela “Minha conta” exatamente como o aluno a vê. Somente leitura." />

      <div className="mb-6 rounded-lg border border-border bg-card p-4">
        <label className="relative block">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Buscar aluno pelo nome" className="pl-9" />
        </label>
        <ul className="mt-3 max-h-60 divide-y divide-border overflow-y-auto rounded-md border border-border text-sm">
          {lista.isLoading && <li className="px-3 py-2 text-muted-foreground">Carregando…</li>}
          {lista.isError && <li className="px-3 py-2 text-destructive">Não consegui carregar a lista de alunos.</li>}
          {lista.data?.length === 0 && <li className="px-3 py-2 text-muted-foreground">Nenhum aluno encontrado.</li>}
          {lista.data?.map((a) => {
            const info = STUDENT_STATUS[a.status as keyof typeof STUDENT_STATUS];
            return (
              <li key={a.id}>
                <button
                  type="button"
                  onClick={() => void navigate({ search: { aluno: a.id } })}
                  data-active={a.id === aluno}
                  className="flex w-full items-center justify-between gap-3 px-3 py-2 text-left hover:bg-muted/40 data-[active=true]:bg-muted/60"
                >
                  <span>{a.full_name}</span>
                  {info && <StatusPill tone={info.tone}>{info.label}</StatusPill>}
                </button>
              </li>
            );
          })}
        </ul>
      </div>

      {!aluno ? (
        <EmptyState title="Escolha um aluno" description="Selecione alguém na lista acima para ver a tela dele." />
      ) : visao.isLoading ? (
        <Skeleton className="h-48 w-full" />
      ) : visao.isError || !visao.data ? (
        <EmptyState title="Não consegui abrir este aluno" description={visao.error instanceof Error ? visao.error.message : "Tente de novo."} />
      ) : (
        <>
          <div className="mb-4 flex items-center gap-2 rounded-md border border-primary/40 bg-primary/5 px-4 py-2.5 text-sm">
            <Eye className="h-4 w-4 shrink-0 text-primary" />
            <span>
              Você está vendo como <strong>{visao.data.alunos[0]?.full_name}</strong>. Somente leitura: nada aqui paga, marca presença nem muda dados.
            </span>
          </div>
          <CartoesDoAluno alunos={visao.data.alunos} cobrancas={visao.data.cobrancas} evolucoes={visao.data.evolucoes} somenteLeitura />
        </>
      )}
    </>
  );
}
