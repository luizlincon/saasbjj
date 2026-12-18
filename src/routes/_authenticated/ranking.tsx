import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useState } from "react";
import { Crown, Flame } from "lucide-react";
import { toast } from "sonner";
import { AppShell, EmptyState, PageHeader } from "@/components/layout/AppShell";
import { TutorialDoRanking } from "@/components/ranking/TutorialDoRanking";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { useAuth } from "@/hooks/useAuth";
import { BELT_SWATCH, beltLabel, type Belt } from "@/lib/checkmat";
import { ligaDe, proximaLiga, type Periodo } from "@/lib/ranking";
import { definirParticipacaoFn, rankingAdultosFn } from "@/services/ranking.functions";
import type { ItemDoRanking } from "@/services/ranking.server";

export const Route = createFileRoute("/_authenticated/ranking")({
  head: () => ({
    meta: [
      { title: "Ranking — FlowFight Academy" },
      { name: "description", content: "Jogo da Presença: ranking de treino dos alunos da FlowFight Academy." },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: RankingPage,
});

const MEDALHA = ["from-yellow-300 to-amber-500 text-amber-950", "from-slate-200 to-slate-400 text-slate-900", "from-orange-300 to-orange-600 text-orange-950"];

function Avatar({ item, tamanho, periodo }: { item: ItemDoRanking; tamanho: string; periodo: Periodo }) {
  const [falhou, setFalhou] = useState(false);
  const liga = ligaDe(item.pontos, periodo);
  return (
    <span className="relative inline-flex shrink-0">
      <span className={`relative inline-flex items-center justify-center overflow-hidden rounded-full border-2 border-border bg-muted font-display ${tamanho}`}>
        {item.temFoto && !falhou ? (
          <img src={`/api/public/ranking-foto/${item.id}`} alt="" loading="lazy" className="h-full w-full object-cover" onError={() => setFalhou(true)} />
        ) : (
          <span aria-hidden>{item.nome.charAt(0).toUpperCase()}</span>
        )}
        <span aria-hidden className="absolute inset-x-0 bottom-0 h-1.5" style={{ background: BELT_SWATCH[item.faixa as Belt] ?? "transparent" }} />
      </span>
      <span
        title={`Liga ${liga.nome}`}
        aria-label={`Liga ${liga.nome}`}
        className="absolute -right-1 -top-1 flex h-6 w-6 items-center justify-center rounded-full border border-border bg-background text-sm leading-none shadow"
      >
        {liga.peca}
      </span>
    </span>
  );
}

function Podio({ itens, periodo }: { itens: ItemDoRanking[]; periodo: Periodo }) {
  // Ordem visual: 2º, 1º, 3º. Só sobe ao pódio quem já tem troféus (início de mês, todo mundo zerado, não tem pódio).
  const lugares = itens.filter((i) => i.pontos > 0).slice(0, 3);
  const ordem = [lugares[1], lugares[0], lugares[2]].filter((x): x is ItemDoRanking => !!x);
  if (ordem.length === 0) return null;
  return (
    <ol className="mb-6 flex items-end justify-center gap-2 sm:gap-4" aria-label="Pódio">
      {ordem.map((it) => {
        const primeiro = it.posicao === 1;
        return (
          <li key={it.id} className={`flex min-w-0 flex-1 flex-col items-center rounded-2xl border bg-card p-3 text-center sm:max-w-[11rem] ${it.eu ? "border-primary" : "border-border"} ${primeiro ? "pb-6 pt-5" : ""}`}>
            {primeiro && <Crown className="mb-1 h-5 w-5 text-amber-400" aria-hidden />}
            <Avatar item={it} periodo={periodo} tamanho={primeiro ? "h-20 w-20 text-2xl sm:h-24 sm:w-24" : "h-14 w-14 text-lg sm:h-16 sm:w-16"} />
            <span className={`mt-2 rounded-full bg-gradient-to-b px-2.5 py-0.5 text-xs font-bold ${MEDALHA[Math.min(it.posicao, 3) - 1]}`}>{it.posicao}º</span>
            <p className="mt-1.5 w-full truncate text-sm font-semibold">{it.nome}{it.eu ? " (você)" : ""}</p>
            <p className="num text-lg font-bold">🏆 {it.pontos}</p>
          </li>
        );
      })}
    </ol>
  );
}

function RankingPage() {
  const { user } = useAuth();
  const qc = useQueryClient();
  const buscar = useServerFn(rankingAdultosFn);
  const alterar = useServerFn(definirParticipacaoFn);
  const [periodo, setPeriodo] = useState<Periodo>("mes");

  const { data, isPending, isError } = useQuery({
    queryKey: ["ranking-adultos", user?.id, periodo],
    enabled: !!user?.id,
    queryFn: () => buscar({ data: { periodo } }),
    refetchInterval: 120_000,
  });

  const participacao = useMutation({
    mutationFn: (visivel: boolean) => alterar({ data: { visivel } }),
    onSuccess: (r) => {
      toast.success(r.visivel ? "Você entrou no jogo!" : "Você saiu do ranking.");
      void qc.invalidateQueries({ queryKey: ["ranking-adultos"] });
    },
    onError: (e: Error) => toast.error(e.message || "Não foi possível alterar agora."),
  });

  const eu = data?.eu ?? null;
  const naLista = new Set((data?.itens ?? []).filter((i) => i.pontos > 0).slice(0, 3).map((i) => i.id));
  const resto = (data?.itens ?? []).filter((i) => !naLista.has(i.id));
  const minhaLiga = eu?.participa ? ligaDe(eu.pontos, periodo) : null;
  const proxima = eu?.participa ? proximaLiga(eu.pontos, periodo) : null;

  return (
    <AppShell>
      <PageHeader title="Ranking" description="Jogo da Presença: cada aula vale troféus e leva você do Peão ao Rei." />

      <div className="mb-5 flex flex-wrap items-center gap-2">
        <div className="inline-flex rounded-lg bg-muted p-1" role="tablist" aria-label="Categoria">
          <button type="button" role="tab" aria-selected className="rounded-md bg-background px-3 py-1.5 text-sm font-semibold shadow-sm">
            Adultos
          </button>
          <button type="button" role="tab" aria-selected={false} disabled className="rounded-md px-3 py-1.5 text-sm text-muted-foreground opacity-60">
            Kids · em breve
          </button>
        </div>
        <div className="inline-flex rounded-lg bg-muted p-1" role="tablist" aria-label="Período">
          {(["mes", "ano"] as const).map((p) => (
            <button
              key={p}
              type="button"
              role="tab"
              aria-selected={periodo === p}
              onClick={() => setPeriodo(p)}
              className={`rounded-md px-3 py-1.5 text-sm ${periodo === p ? "bg-background font-semibold shadow-sm" : "text-muted-foreground"}`}
            >
              {p === "mes" ? "Temporada do mês" : "Este ano"}
            </button>
          ))}
        </div>
        <TutorialDoRanking />
      </div>

      {eu?.pausado && (
        <section className="mb-6 rounded-lg border border-border bg-card p-5 text-sm text-muted-foreground">
          Você está no jogo, mas pausado: o ranking é só para quem está com a matrícula em dia. Assim que regularizar, você volta sozinho, com seus troféus.
        </section>
      )}

      {eu?.elegivel && !eu.participa && !eu.pausado && (
        <section className="mb-6 rounded-lg border border-primary/40 bg-primary/5 p-5">
          <div className="flex items-center gap-2">
            <span aria-hidden className="text-2xl">♟</span>
            <h2 className="font-display text-xl">Entre no jogo</h2>
          </div>
          <p className="mt-2 text-sm text-muted-foreground">
            Ao entrar, os alunos veem seu primeiro nome com a inicial do sobrenome, sua foto de perfil (se tiver), sua faixa e seus troféus. Você pode sair quando quiser.
          </p>
          <Button className="mt-4" disabled={participacao.isPending} onClick={() => participacao.mutate(true)}>
            {participacao.isPending ? "Entrando..." : "Quero jogar"}
          </Button>
        </section>
      )}

      {eu?.participa && minhaLiga && (
        <section className="mb-6 rounded-lg border border-primary/40 bg-card p-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-4">
              <span aria-hidden className="flex h-16 w-16 items-center justify-center rounded-2xl border border-border bg-muted text-4xl">
                {minhaLiga.peca}
              </span>
              <div>
                <p className="eyebrow text-muted-foreground">Sua liga</p>
                <p className="font-display text-2xl">{minhaLiga.nome}</p>
                <p className="text-sm text-muted-foreground">
                  {eu.posicao}º lugar · <span className="num">🏆 {eu.pontos}</span> troféus
                </p>
              </div>
            </div>
            <Button variant="outline" size="sm" disabled={participacao.isPending} onClick={() => participacao.mutate(false)}>
              Sair do ranking
            </Button>
          </div>
          <div className="mt-4 space-y-1.5 text-sm text-muted-foreground">
            {proxima && (
              <p>
                Faltam <strong className="text-foreground">{proxima.faltam}</strong> troféus para a liga {proxima.liga.peca} {proxima.liga.nome}.
              </p>
            )}
            <p className="flex items-center gap-1.5">
              <Flame className="h-4 w-4 text-orange-400" aria-hidden />
              {eu.faltam === null ? "Você está na frente. Continue treinando!" : `Faltam ${eu.faltam} troféus para passar o próximo.`}
            </p>
          </div>
        </section>
      )}

      {isPending && !isError ? (
        <Skeleton className="h-64 w-full" />
      ) : isError ? (
        <EmptyState title="Não consegui carregar o ranking" description="Atualize a página em instantes. Se continuar, fale com a recepção." />
      ) : !data?.itens.length ? (
        <EmptyState title="Ninguém no jogo ainda" description="Seja o primeiro: entre no jogo e comece a somar troféus a cada aula." />
      ) : (
        <>
          <Podio itens={data.itens} periodo={periodo} />
          {resto.length > 0 && (
            <ol className="divide-y divide-border overflow-hidden rounded-lg border border-border bg-card">
              {resto.map((it) => (
                <li key={it.id} className={`flex items-center gap-3 px-4 py-3 ${it.eu ? "bg-primary/10" : ""}`}>
                  <span className="num w-7 text-center text-sm font-bold text-muted-foreground">{it.posicao}º</span>
                  <Avatar item={it} periodo={periodo} tamanho="h-10 w-10 text-sm" />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium">{it.nome}{it.eu ? " (você)" : ""}</p>
                    <p className="text-xs text-muted-foreground">{beltLabel(it.faixa as Belt)} · {it.aulas} {it.aulas === 1 ? "aula" : "aulas"}</p>
                  </div>
                  <span className="num text-sm font-bold">🏆 {it.pontos}</span>
                </li>
              ))}
            </ol>
          )}
          <p className="mt-3 text-xs text-muted-foreground">
            {data.totalDeParticipantes} {data.totalDeParticipantes === 1 ? "aluno joga" : "alunos jogam"}. Os troféus vêm das presenças registradas na academia.
          </p>
        </>
      )}
    </AppShell>
  );
}
