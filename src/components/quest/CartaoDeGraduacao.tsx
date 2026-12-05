import { Award, CalendarDays, Hourglass } from "lucide-react";
import { beltLabel, GRAU_MAXIMO, type Belt } from "@/lib/checkmat";
import type { QuestDoAluno } from "@/services/checkmat-quest.server";
import { ContadorAnimado } from "./ContadorAnimado";
import { FaixaDoAluno } from "./FaixaDoAluno";

const LARANJA = "#FF7A00";
const dataBR = (iso: string) => iso.split("-").reverse().join("/");

/** O que o aluno está buscando agora, em texto. */
function proximoMarco(g: NonNullable<QuestDoAluno["graduacao"]>, faixa: Belt): string | null {
  const c = g.ciclo;
  if (c.marco === "proximo_grau" && c.grauAlvo) return `Próximo: ${beltLabel(faixa, c.grauAlvo)}`;
  if (c.marco === "avaliacao_faixa" && c.faixaAlvo)
    return `Próximo: avaliação para a faixa ${beltLabel(c.faixaAlvo)}`;
  return null;
}

/**
 * "Minha graduação": faixa e graus REAIS, contagem regressiva do ciclo (duração configurável, padrão 4 meses), presenças do ciclo e histórico.
 * A contagem nunca é aprovação: quando fecha, o aluno é orientado a falar com o professor, que avalia e confirma.
 */
export function CartaoDeGraduacao({ aluno }: { aluno: QuestDoAluno }) {
  const kids = aluno.tipo === "kids";
  const g = aluno.graduacao;
  const faixa = aluno.faixa as Belt;

  if (!g) {
    return (
      <section className="rounded-xl border border-border bg-card p-4">
        <div className="flex items-center gap-2">
          <Award className="h-4 w-4" aria-hidden />
          <h2 className="font-display text-lg">Minha graduação</h2>
        </div>
        <div className="mt-3">
          <FaixaDoAluno faixa={faixa} grau={aluno.grau} />
        </div>
        <p className="mt-2 text-sm text-muted-foreground">
          Sua faixa e seus graus são os de verdade, confirmados pelo professor.
        </p>
      </section>
    );
  }

  const c = g.ciclo;
  const marco = proximoMarco(g, faixa);
  const pct = c.percentual;

  return (
    <section className="rounded-xl border border-border bg-card p-4 sm:col-span-2">
      <div className="flex items-center gap-2">
        <Award className="h-4 w-4" aria-hidden />
        <h2 className="font-display text-lg">Minha graduação</h2>
      </div>

      <div className="mt-3 grid gap-5 sm:grid-cols-2">
        <div className="min-w-0">
          <FaixaDoAluno faixa={faixa} grau={aluno.grau} grande />
          {c.marco === "faixa_final" ? (
            <p className="mt-3 text-sm text-muted-foreground">
              Você está na faixa final. Os graus daqui em diante são decididos pelo professor.
            </p>
          ) : (
            <p className="mt-3 text-sm text-muted-foreground">
              {c.grausRestantes === 0
                ? `Você já tem os ${GRAU_MAXIMO} graus desta faixa.`
                : `${c.grausRestantes === 1 ? "Falta 1 grau" : `Faltam ${c.grausRestantes} graus`} para completar a faixa.`}
            </p>
          )}
          <p className="mt-2 text-xs text-muted-foreground">
            A cada {c.mesesPorCiclo} {c.mesesPorCiclo === 1 ? "mês" : "meses"} de treino você pode receber 1 grau. Cada faixa tem {GRAU_MAXIMO} graus.
          </p>
        </div>

        {c.marco !== "faixa_final" && (
          <div className="min-w-0">
            {marco && <p className="text-sm font-semibold">{marco}</p>}
            {c.prontoParaAvaliar ? (
              <div
                className="quest-pop mt-2 rounded-lg border border-[#FF7A00]/60 bg-[#FF7A00]/10 p-3"
                role="status"
              >
                <p className="flex items-center gap-2 text-sm font-semibold">
                  <Hourglass className="h-4 w-4" style={{ color: LARANJA }} aria-hidden />
                  {kids
                    ? "Seu ciclo fechou! Fale com o professor."
                    : `Seu ciclo de ${c.mesesPorCiclo} ${c.mesesPorCiclo === 1 ? "mês" : "meses"} fechou.`}
                </p>
                <p className="mt-1 text-xs text-muted-foreground">
                  O professor avalia você e confirma{" "}
                  {c.marco === "proximo_grau" ? "o seu grau" : "a troca de faixa"}. A contagem não é
                  aprovação automática.
                </p>
              </div>
            ) : (
              <>
                <p className="num mt-1 font-display text-4xl leading-none">
                  <ContadorAnimado valor={c.diasRestantes} />{" "}
                  <span className="font-sans text-sm text-muted-foreground">
                    {c.diasRestantes === 1 ? "dia" : "dias"} para o fim do ciclo
                  </span>
                </p>
                <div
                  role="progressbar"
                  aria-label={`Progresso do ciclo de ${c.mesesPorCiclo} ${c.mesesPorCiclo === 1 ? "mês" : "meses"}`}
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-valuenow={pct}
                  className="mt-3 h-3 overflow-hidden rounded-full bg-muted"
                >
                  <div
                    className="h-full rounded-full transition-[width] duration-700 ease-out motion-reduce:transition-none"
                    style={{
                      width: `${pct}%`,
                      background: `linear-gradient(90deg, ${LARANJA}, #FFB366)`,
                    }}
                  />
                </div>
                <p className="mt-1.5 text-xs text-muted-foreground">
                  Ciclo de {dataBR(c.inicioISO)} a {dataBR(c.fimISO)}. A contagem não é aprovação: o
                  professor avalia e confirma.
                </p>
              </>
            )}
            <p className="mt-3 flex items-center gap-1.5 text-sm text-muted-foreground">
              <CalendarDays className="h-4 w-4" aria-hidden />
              <span>
                <strong className="num text-foreground">{c.presencasNoCiclo}</strong>{" "}
                {c.presencasNoCiclo === 1 ? "presença" : "presenças"} neste ciclo
              </span>
            </p>
          </div>
        )}
      </div>

      {g.historico.length > 0 && (
        <details className="mt-4 rounded-lg border border-border bg-background/60 p-3">
          <summary className="cursor-pointer text-sm font-semibold">
            Histórico de graduações ({g.historico.length})
          </summary>
          <ol className="mt-2 space-y-1.5">
            {g.historico.map((h, i) => (
              <li
                key={`${h.data}-${h.faixa}-${h.grau}-${i}`}
                className="flex items-center justify-between gap-3 text-sm"
              >
                <span>{beltLabel(h.faixa as Belt, h.grau)}</span>
                <span className="num text-xs text-muted-foreground">{dataBR(h.data)}</span>
              </li>
            ))}
          </ol>
        </details>
      )}
    </section>
  );
}
