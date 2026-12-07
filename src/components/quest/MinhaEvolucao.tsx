import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Medal, Minus, TrendingDown, TrendingUp, LineChart } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { META_MAXIMA, META_MINIMA } from "@/lib/quest-evolucao";
import type { QuestDoAluno } from "@/services/checkmat-quest.server";
import { definirMetaFn } from "@/services/quest-ranking.functions";
import { texto } from "@/lib/quest-textos";

const LARANJA = "#B99A5B";
const MESES = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];
const rotuloDoMes = (mes: string) => MESES[Number(mes.slice(5, 7)) - 1] ?? mes;

/**
 * "Minha evolução": presenças do mês contra a meta que o aluno escolheu, comparação com o mês anterior até o mesmo dia, histórico dos
 * últimos 6 meses, sequência, melhor mês e conquistas. A meta é só para acompanhar: não dá ponto e não muda o ranking.
 */
export function MinhaEvolucao({ aluno }: { aluno: QuestDoAluno }) {
  const e = aluno.evolucao;
  const kids = aluno.tipo === "kids";
  const definir = useServerFn(definirMetaFn);
  const qc = useQueryClient();
  const [rascunho, setRascunho] = useState<string>(String(e.meta ?? e.metaSugerida));

  const salvar = useMutation({
    mutationFn: (treinosPorMes: number) =>
      definir({ data: { studentId: aluno.studentId, treinosPorMes } }),
    onSuccess: (r) => {
      toast.success(`Meta salva: ${r.meta} treinos por mês.`);
      void qc.invalidateQueries({ queryKey: ["checkmat-quest"] });
    },
    onError: (err: Error) => toast.error(err.message || "Não foi possível salvar a meta."),
  });

  const maior = Math.max(1, ...e.historico.map((h) => h.presencas), e.meta ?? 0);
  const TendenciaIcone =
    e.tendencia === "subindo" ? TrendingUp : e.tendencia === "descendo" ? TrendingDown : Minus;
  const valor = Number(rascunho);
  const valido = Number.isInteger(valor) && valor >= META_MINIMA && valor <= META_MAXIMA;
  const ultimasMedalhas = (aluno.medalhas?.lista ?? [])
    .filter((m) => m.conquistada)
    .sort((a, b) => String(b.conquistadaEm).localeCompare(String(a.conquistadaEm)))
    .slice(0, 3);

  return (
    <section
      className="rounded-xl border border-border bg-card p-4"
      aria-labelledby={`evolucao-${aluno.studentId}`}
    >
      <div className="flex items-center gap-2">
        <LineChart className="h-4 w-4 text-sky-400" aria-hidden />
        <h2 id={`evolucao-${aluno.studentId}`} className="font-display text-lg">
          Minha evolução
        </h2>
      </div>

      <div className="mt-3 grid gap-4 sm:grid-cols-2">
        <div className="min-w-0">
          <p className="text-xs text-muted-foreground">Meta de treinos neste mês</p>
          <p className="num mt-1 font-display text-3xl leading-none">
            {e.presencasNoMes}
            {e.meta !== null && (
              <span className="font-sans text-base text-muted-foreground"> de {e.meta}</span>
            )}
          </p>
          {e.meta !== null ? (
            <>
              <div
                role="progressbar"
                aria-label="Progresso da meta do mês"
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={e.percentualDaMeta ?? 0}
                className="mt-2 h-3 overflow-hidden rounded-full bg-muted"
              >
                <div
                  className="h-full rounded-full transition-[width] duration-700 ease-out motion-reduce:transition-none"
                  style={{
                    width: `${e.percentualDaMeta ?? 0}%`,
                    background: `linear-gradient(90deg, ${LARANJA}, #D8C08E)`,
                  }}
                />
              </div>
              <p className="mt-1.5 text-xs text-muted-foreground">
                {e.faltamParaMeta === 0
                  ? texto("metaBatida", aluno.tipo)
                  : `Faltam ${e.faltamParaMeta} ${e.faltamParaMeta === 1 ? "treino" : "treinos"} para a meta.`}
              </p>
            </>
          ) : (
            <p className="mt-1.5 text-xs text-muted-foreground">
              Escolha quantos treinos por mês você quer fazer ({e.metaSugerida} é uma boa meta).
            </p>
          )}

          {aluno.metaDisponivel && (
            <form
              className="mt-3 flex flex-wrap items-end gap-2"
              onSubmit={(ev) => {
                ev.preventDefault();
                if (valido) salvar.mutate(valor);
              }}
            >
              <label className="text-xs text-muted-foreground">
                Treinos por mês
                <input
                  type="number"
                  min={META_MINIMA}
                  max={META_MAXIMA}
                  inputMode="numeric"
                  value={rascunho}
                  onChange={(ev) => setRascunho(ev.target.value)}
                  className="mt-1 block h-11 w-24 rounded-md md:h-9 border border-border bg-background px-3 text-sm text-foreground outline-none focus:border-primary"
                />
              </label>
              <Button
                type="submit"
                size="sm"
                className="min-h-11 md:min-h-0"
                disabled={!valido || salvar.isPending || valor === e.meta}
              >
                {salvar.isPending ? "Salvando…" : "Salvar meta"}
              </Button>
            </form>
          )}
          <p className="mt-2 text-[11px] text-muted-foreground">
            A meta é só para você acompanhar: ela não dá pontos e não muda a sua posição no ranking.
          </p>
        </div>

        <div className="min-w-0">
          <p className="text-xs text-muted-foreground">Comparado ao mês passado, até o mesmo dia</p>
          <p className="mt-1 flex items-center gap-2 text-sm">
            <TendenciaIcone
              className={`h-5 w-5 ${e.tendencia === "subindo" ? "text-emerald-400" : e.tendencia === "descendo" ? "text-amber-400" : "text-muted-foreground"}`}
              aria-hidden
            />
            <span>
              <strong className="num">{e.presencasNoMes}</strong> agora contra{" "}
              <strong className="num">{e.mesAnteriorAteHoje}</strong>
              {e.tendencia === "subindo" && ` (+${e.diferenca})`}
              {e.tendencia === "descendo" && ` (${e.diferenca})`}
              {e.tendencia === "estavel" && " (igual)"}
            </span>
          </p>

          <p className="mt-3 text-xs text-muted-foreground">Presenças por mês</p>
          <ul
            className="mt-1.5 flex h-24 items-end gap-2"
            aria-label="Presenças nos últimos 6 meses"
          >
            {e.historico.map((h) => (
              <li
                key={h.mes}
                className="flex h-full min-w-0 flex-1 flex-col items-center justify-end gap-1"
              >
                <span className="num text-[10px] text-muted-foreground">{h.presencas}</span>
                <span
                  aria-hidden
                  className={`w-full rounded-t-sm transition-[height] duration-700 ease-out motion-reduce:transition-none ${h.mes === e.mes ? "" : "bg-muted-foreground/40"}`}
                  style={{
                    height: `${Math.max(h.presencas > 0 ? 6 : 2, (h.presencas / maior) * 100)}%`,
                    ...(h.mes === e.mes ? { background: LARANJA } : {}),
                  }}
                />
                <span className="text-[10px] uppercase text-muted-foreground">
                  {rotuloDoMes(h.mes)}
                </span>
              </li>
            ))}
          </ul>
        </div>
      </div>

      <dl className="mt-4 grid grid-cols-2 gap-3 border-t border-border pt-3 sm:grid-cols-3">
        <div>
          <dt className="text-xs text-muted-foreground">Sequência</dt>
          <dd className="num font-display text-xl">
            {aluno.sequenciaSemanas}{" "}
            <span className="font-sans text-xs text-muted-foreground">
              {aluno.sequenciaSemanas === 1 ? "semana" : "semanas"}
            </span>
          </dd>
        </div>
        <div>
          <dt className="text-xs text-muted-foreground">Melhor mês</dt>
          <dd className="num font-display text-xl">
            {e.melhorMes ? e.melhorMes.presencas : "—"}{" "}
            <span className="font-sans text-xs text-muted-foreground">
              {e.melhorMes ? `treinos em ${rotuloDoMes(e.melhorMes.mes)}` : ""}
            </span>
          </dd>
        </div>
        <div className="col-span-2 sm:col-span-1">
          <dt className="flex items-center gap-1 text-xs text-muted-foreground">
            <Medal className="h-3 w-3" aria-hidden /> Conquistas
          </dt>
          <dd className="text-sm">
            {aluno.medalhas ? (
              <>
                <strong className="num">{aluno.medalhas.conquistadas}</strong> de{" "}
                {aluno.medalhas.total}
                {ultimasMedalhas.length > 0 && (
                  <span className="block truncate text-xs text-muted-foreground">
                    {ultimasMedalhas.map((m) => m.nome).join(" · ")}
                  </span>
                )}
              </>
            ) : (
              <span className="text-xs text-muted-foreground">em breve</span>
            )}
          </dd>
        </div>
      </dl>
    </section>
  );
}
