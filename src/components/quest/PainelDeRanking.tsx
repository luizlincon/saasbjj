import { Link } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Trophy } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { PERIODOS_DO_QUEST, ROTULO_DO_PERIODO, type Periodo } from "@/lib/ranking";
import type { QuestDoAluno } from "@/services/checkmat-quest.server";
import { autorizarRankingKidsFn, rankingDoQuestFn } from "@/services/quest-ranking.functions";

const dataBR = (iso: string) => iso.split("-").reverse().slice(0, 2).join("/");

/**
 * Ranking dentro do Checkmat Quest: Kids e adultos em listas separadas, nos períodos semanal, mensal e temporada. A lista só mostra nome
 * abreviado e troféus (e nunca foto de criança). Criança só entra com a autorização do RESPONSÁVEL; a família sempre vê a posição da
 * própria criança. Os pontos vêm só das presenças: nada aqui é decidido pelo navegador.
 */
export function PainelDeRanking({ aluno }: { aluno: QuestDoAluno }) {
  const kids = aluno.tipo === "kids";
  const buscar = useServerFn(rankingDoQuestFn);
  const autorizar = useServerFn(autorizarRankingKidsFn);
  const qc = useQueryClient();
  const [periodo, setPeriodo] = useState<Periodo>("mes");

  const { data, isPending, isError } = useQuery({
    queryKey: ["quest-ranking", aluno.studentId, periodo],
    queryFn: () => buscar({ data: { studentId: aluno.studentId, periodo } }),
    staleTime: 60_000,
  });

  const trocar = useMutation({
    mutationFn: (autorizado: boolean) =>
      autorizar({ data: { studentId: aluno.studentId, autorizado } }),
    onSuccess: (r) => {
      toast.success(
        r.autorizado
          ? "Pronto! A criança agora aparece no ranking Kids."
          : "A criança saiu do ranking Kids.",
      );
      void qc.invalidateQueries({ queryKey: ["quest-ranking"] });
    },
    onError: (e: Error) => toast.error(e.message || "Não foi possível mudar agora."),
  });

  const primeiroNome = aluno.nome.split(" ")[0] ?? "a criança";

  return (
    <section
      className="rounded-xl border border-border bg-card p-4 sm:col-span-2"
      aria-labelledby={`ranking-${aluno.studentId}`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Trophy className="h-4 w-4 text-amber-400" aria-hidden />
          <h2 id={`ranking-${aluno.studentId}`} className="font-display text-lg">
            {kids ? "Ranking Kids" : "Ranking dos adultos"}
          </h2>
        </div>
        <div
          role="tablist"
          aria-label="Período do ranking"
          className="inline-flex rounded-lg bg-muted p-1"
        >
          {PERIODOS_DO_QUEST.map((p) => (
            <button
              key={p}
              type="button"
              role="tab"
              aria-selected={periodo === p}
              onClick={() => setPeriodo(p)}
              className={`rounded-md px-2.5 py-1 text-xs ${periodo === p ? "bg-background font-semibold shadow-sm" : "text-muted-foreground"}`}
            >
              {ROTULO_DO_PERIODO[p]}
            </button>
          ))}
        </div>
      </div>

      {isPending && !isError ? (
        <Skeleton className="mt-3 h-40 w-full" />
      ) : isError || !data ? (
        <p className="mt-3 text-sm text-muted-foreground">
          Não consegui carregar o ranking agora. Atualize a página em instantes.
        </p>
      ) : !data.ativo ? (
        <p
          className="mt-3 rounded-lg border border-border bg-background/60 p-3 text-sm text-muted-foreground"
          role="status"
        >
          O ranking Kids está pausado pela academia por enquanto. As autorizações dos responsáveis
          ficam guardadas e voltam a valer quando ele for reativado.
        </p>
      ) : (
        <>
          <p className="mt-1 text-xs text-muted-foreground">
            De {dataBR(data.de)} a {dataBR(data.ate)} · só as presenças contam, e a meta individual
            nunca muda a sua posição.
          </p>

          <div className="mt-3 rounded-lg border border-border bg-background/60 p-3" role="status">
            {data.eu.participa ? (
              <>
                <p className="text-sm">
                  {kids ? `${primeiroNome} está` : "Você está"} em{" "}
                  <strong className="num text-base">{data.eu.posicao}º</strong> lugar, na liga{" "}
                  <strong>
                    {data.eu.liga.peca} {data.eu.liga.nome}
                  </strong>{" "}
                  com <span className="num font-semibold">{data.eu.pontos}</span> troféus.
                </p>
                <p className="mt-1 text-xs text-muted-foreground">
                  {data.eu.faltam !== null
                    ? `Faltam ${data.eu.faltam} troféus para passar quem está logo acima. `
                    : "Primeiro lugar! "}
                  {data.eu.proximaLiga
                    ? `Próxima liga: ${data.eu.proximaLiga.nome}, a ${data.eu.proximaLiga.faltam} troféus.`
                    : "Liga máxima!"}
                </p>
              </>
            ) : (
              <>
                <p className="text-sm">
                  {kids ? `${primeiroNome} ainda não aparece` : "Você ainda não aparece"} na lista.
                  Neste período ficaria em{" "}
                  <strong className="num text-base">{data.eu.posicaoSeria}º</strong> lugar, com{" "}
                  <span className="num font-semibold">{data.eu.pontos}</span> troféus (
                  {data.eu.liga.peca} {data.eu.liga.nome}).
                </p>
                <p className="mt-1 text-xs text-muted-foreground">
                  Só a sua família vê isso. Os outros alunos não veem nada seu enquanto você não
                  autorizar.
                </p>
              </>
            )}

            {kids && data.podeAutorizar && (
              <div className="mt-3 flex flex-wrap items-center gap-2">
                <Button
                  size="sm"
                  variant={data.autorizado ? "outline" : "default"}
                  disabled={trocar.isPending}
                  onClick={() => trocar.mutate(!data.autorizado)}
                >
                  {trocar.isPending
                    ? "Salvando…"
                    : data.autorizado
                      ? `Tirar ${primeiroNome} do ranking`
                      : `Autorizar ${primeiroNome} no ranking Kids`}
                </Button>
                <p className="text-[11px] text-muted-foreground">
                  Aparece só nome e inicial do sobrenome, sem foto. Você pode desfazer quando
                  quiser.
                </p>
              </div>
            )}
            {kids && !data.podeAutorizar && !data.autorizado && (
              <p className="mt-2 text-xs text-muted-foreground">
                Peça ao responsável para autorizar a participação no ranking Kids.
              </p>
            )}
            {!kids && !data.eu.participa && (
              <Link
                to="/ranking"
                className="mt-2 inline-block text-sm font-semibold underline underline-offset-4"
              >
                Entrar no ranking dos adultos
              </Link>
            )}
          </div>

          {data.itens.length === 0 ? (
            <p className="mt-3 text-sm text-muted-foreground">
              Ninguém na lista ainda neste período.{" "}
              {kids ? "Peça ao responsável para autorizar e seja o primeiro!" : ""}
            </p>
          ) : (
            <ol className="mt-3 divide-y divide-border rounded-lg border border-border">
              {data.itens.map((i) => (
                <li
                  key={`${i.posicao}-${i.nome}`}
                  className={`flex items-center gap-3 px-3 py-2 text-sm ${i.eu ? "bg-[#FF7A00]/10 font-semibold" : ""}`}
                  aria-current={i.eu ? "true" : undefined}
                >
                  <span className="num w-7 shrink-0 text-center text-muted-foreground">
                    {i.posicao}º
                  </span>
                  <span className="min-w-0 flex-1 truncate">
                    {i.nome}{" "}
                    {i.eu && (
                      <span className="text-xs font-normal text-muted-foreground">
                        ({kids ? primeiroNome : "você"})
                      </span>
                    )}
                  </span>
                  <span title={`Liga ${i.liga.nome}`} aria-label={`Liga ${i.liga.nome}`}>
                    {i.liga.peca}
                  </span>
                  <span className="num w-14 shrink-0 text-right">{i.pontos}</span>
                </li>
              ))}
            </ol>
          )}
          <p className="mt-2 text-[11px] text-muted-foreground">
            {data.totalDeParticipantes}{" "}
            {data.totalDeParticipantes === 1 ? "participante" : "participantes"} · mostrando as{" "}
            {data.itens.length} primeiras posições.
          </p>
        </>
      )}
    </section>
  );
}
