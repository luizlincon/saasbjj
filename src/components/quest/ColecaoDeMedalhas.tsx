import { Medal } from "lucide-react";
import type { QuestDoAluno } from "@/services/checkmat-quest.server";
import { MedalhaEmblema } from "./MedalhaEmblema";
import { ROTULO_RARIDADE } from "@/lib/quest-medalhas";

const LARANJA = "#FF7A00";
const dataBR = (iso: string) => iso.split("-").reverse().join("/");

/**
 * Coleção de medalhas do aluno: conquistadas em cores (com a data) e bloqueadas em cinza, com o critério e o andamento.
 * É reconhecimento, não graduação: nada aqui muda faixa ou grau.
 */
export function ColecaoDeMedalhas({ aluno }: { aluno: QuestDoAluno }) {
  const m = aluno.medalhas;
  if (!m || m.total === 0) return null;
  const kids = aluno.tipo === "kids";

  return (
    <section
      className="rounded-xl border border-border bg-card p-4"
      aria-labelledby={`medalhas-${aluno.studentId}`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Medal className="h-4 w-4 text-amber-400" aria-hidden />
          <h2 id={`medalhas-${aluno.studentId}`} className="font-display text-lg">
            Conquistas
          </h2>
        </div>
        <p className="num text-sm text-muted-foreground">
          <strong className="text-foreground">{m.conquistadas}</strong> de {m.total}{" "}
          {m.total === 1 ? "medalha" : "medalhas"}
        </p>
      </div>
      <p className="mt-1 text-xs text-muted-foreground">
        {kids
          ? "Junte medalhas treinando e cumprindo os desafios!"
          : "As medalhas reconhecem a sua constância. Elas nunca mudam a sua faixa ou os seus graus."}
      </p>

      <ul className="mt-4 grid gap-3 sm:grid-cols-2">
        {m.lista.map((x) => (
          <li
            key={x.id}
            className={`flex gap-3 rounded-lg border p-3 ${x.conquistada ? "border-border bg-background/60" : "border-dashed border-border bg-background/30"} ${x.nova ? "quest-pop border-[#FF7A00]/70" : ""}`}
          >
            <MedalhaEmblema
              icone={x.icone}
              imagem={x.imagem}
              raridade={x.raridade}
              conquistada={x.conquistada}
            />
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                <h3 className="text-sm font-semibold">{x.nome}</h3>
                {x.nova && (
                  <span className="rounded-full bg-[#FF7A00] px-2 py-0.5 text-[10px] font-bold uppercase text-black">
                    Nova!
                  </span>
                )}
              </div>
              <p className="text-[11px] uppercase tracking-wide text-muted-foreground">
                {ROTULO_RARIDADE[x.raridade]}
              </p>
              {x.conquistada ? (
                <>
                  <p className="mt-1 text-xs text-muted-foreground">{x.descricao}</p>
                  {x.conquistadaEm && (
                    <p className="num mt-1 text-xs text-muted-foreground">
                      Conquistada em {dataBR(x.conquistadaEm)}
                    </p>
                  )}
                </>
              ) : (
                <>
                  <p className="mt-1 text-xs text-muted-foreground">{x.criterio}</p>
                  {x.atual !== null && (
                    <>
                      <div
                        role="progressbar"
                        aria-label={`Progresso da medalha ${x.nome}`}
                        aria-valuemin={0}
                        aria-valuemax={100}
                        aria-valuenow={x.percentual}
                        className="mt-2 h-2 overflow-hidden rounded-full bg-muted"
                      >
                        <div
                          className="h-full rounded-full transition-[width] duration-700 ease-out motion-reduce:transition-none"
                          style={{
                            width: `${x.percentual}%`,
                            background: `linear-gradient(90deg, ${LARANJA}, #FFB366)`,
                          }}
                        />
                      </div>
                      <p className="num mt-1 text-[11px] text-muted-foreground">
                        {x.atual}/{x.alvo}
                      </p>
                    </>
                  )}
                </>
              )}
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
