/**
 * Grade de aulas da página inicial, montada a partir das turmas ativas da aba Turmas (mesmos nomes e horários).
 * `null` numa célula = sem aula naquele dia.
 */
export interface TurmaPublica {
  name: string;
  weekdays: number[] | null;
  start_time: string;
  end_time: string;
  age_group: string | null;
}
export interface LinhaDaGrade {
  hora: string;
  aulas: Array<string | null>;
}
export interface GrupoDaGrade {
  titulo: string;
  dias: string[];
  linhas: LinhaDaGrade[];
}

const NOMES_DOS_DIAS: Record<number, string> = { 1: "Segunda", 2: "Terça", 3: "Quarta", 4: "Quinta", 5: "Sexta", 6: "Sábado", 0: "Domingo" };
const ORDEM_DOS_DIAS = [1, 2, 3, 4, 5, 6, 0];

/** "08:00:00" -> "8h"; "09:30:00" -> "9h30". */
export function horaCurta(t: string): string {
  const [h = "0", m = "00"] = t.split(":");
  return m === "00" ? `${Number(h)}h` : `${Number(h)}h${m}`;
}

function grupoDaTurma(t: TurmaPublica): "adulto" | "kids" {
  return t.age_group === "adult" || t.age_group === null || t.age_group === "" ? "adulto" : "kids";
}

export function montarGrade(turmas: TurmaPublica[]): GrupoDaGrade[] {
  const grupos: Array<{ chave: "adulto" | "kids"; titulo: string }> = [
    { chave: "adulto", titulo: "Adulto" },
    { chave: "kids", titulo: "Kids e Teens" },
  ];
  const saida: GrupoDaGrade[] = [];
  for (const g of grupos) {
    const doGrupo = turmas.filter((t) => grupoDaTurma(t) === g.chave && (t.weekdays?.length ?? 0) > 0);
    if (doGrupo.length === 0) continue;
    const usados = new Set(doGrupo.flatMap((t) => t.weekdays ?? []));
    const dias = ORDEM_DOS_DIAS.filter((d) => usados.has(d));
    const horarios = [...new Set(doGrupo.map((t) => `${t.start_time}|${t.end_time}`))].sort();
    const linhas: LinhaDaGrade[] = horarios.map((h) => {
      const [ini = "", fim = ""] = h.split("|");
      return {
        hora: `${horaCurta(ini)} – ${horaCurta(fim)}`,
        aulas: dias.map((d) => {
          const nomes = doGrupo.filter((t) => t.start_time === ini && t.end_time === fim && t.weekdays?.includes(d)).map((t) => t.name);
          return nomes.length ? [...new Set(nomes)].join(" / ") : null;
        }),
      };
    });
    saida.push({ titulo: g.titulo, dias: dias.map((d) => NOMES_DOS_DIAS[d]!), linhas });
  }
  return saida;
}

/** Aulas de um dia, em ordem de horário (usado na lista do celular). */
export function aulasDoDia(grupo: GrupoDaGrade, indiceDoDia: number): Array<{ hora: string; aula: string }> {
  return grupo.linhas.flatMap((l) => (l.aulas[indiceDoDia] ? [{ hora: l.hora, aula: l.aulas[indiceDoDia]! }] : []));
}
