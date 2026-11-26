import { aulasDoDia, montarGrade, type TurmaPublica } from "@/lib/grade-horaria";

/** Grade de aulas da página inicial: tabela no computador, lista por dia no celular. */
export function GradeHoraria({ turmas }: { turmas: TurmaPublica[] }) {
  const grade = montarGrade(turmas);
  return (
    <div className="mx-auto mt-12 grid max-w-6xl gap-14">
      {grade.map((g) => (
        <div key={g.titulo} data-cn="subir">
          <h3 className="mb-5 font-display text-fluid-lg tracking-tight text-foreground">{g.titulo}</h3>

          {/* Computador: tabela */}
          <div className="hidden overflow-x-auto md:block">
            <table className="w-full border-collapse text-left text-sm">
              <thead>
                <tr>
                  <th className="w-36 px-3 py-3" scope="col"><span className="sr-only">Horário</span></th>
                  {g.dias.map((d) => (
                    <th key={d} scope="col" className="px-3 py-3 text-xs font-bold uppercase tracking-widest text-accent">{d}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {g.linhas.map((l) => (
                  <tr key={l.hora} className="border-t border-border/20">
                    <th scope="row" className="whitespace-nowrap px-3 py-4 text-sm font-semibold tabular-nums text-foreground">{l.hora}</th>
                    {l.aulas.map((a, i) => (
                      <td key={i} className="px-3 py-4 align-top text-muted-foreground">
                        {a ? <span className="text-foreground/90">{a}</span> : <span aria-hidden>—</span>}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Celular: um cartão por dia */}
          <div className="grid gap-3 md:hidden">
            {g.dias.map((d, i) => {
              const aulas = aulasDoDia(g, i);
              if (aulas.length === 0) return null;
              return (
                <div key={d} className="border border-border/20 bg-background/40 p-4">
                  <p className="mb-2 text-xs font-bold uppercase tracking-widest text-accent">{d}</p>
                  <ul className="grid gap-2">
                    {aulas.map((a) => (
                      <li key={a.hora} className="flex gap-3 text-sm">
                        <span className="w-28 shrink-0 font-semibold tabular-nums text-foreground">{a.hora}</span>
                        <span className="text-muted-foreground">{a.aula}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              );
            })}
          </div>
        </div>
      ))}
    </div>
  );
}
