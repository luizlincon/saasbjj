import { WEEKDAYS } from "@/lib/checkmat";
import { brtParts } from "@/lib/brt";

/** Regras puras da tela "Minhas aulas" (turmas e próxima aula do aluno). Horários sempre em Brasília. */

export interface TurmaDoAluno {
  id: string;
  name: string;
  /** 0 = domingo ... 6 = sábado (padrão JS, como em `classes.weekdays`). */
  weekdays: number[];
  /** `HH:MM` ou `HH:MM:SS`. */
  start_time: string;
  end_time: string | null;
  professor: string | null;
}

export interface ProximaAula {
  turma: TurmaDoAluno;
  /** 0 = hoje, 1 = amanhã... */
  diasAte: number;
  weekday: number;
  /** A aula de hoje já começou e ainda não terminou. */
  emAndamento: boolean;
}

/** Duração presumida quando a turma não tem horário de término. */
const DURACAO_PADRAO_MIN = 60;

const emMinutos = (hhmm: string): number | null => {
  const m = /^(\d{1,2}):(\d{2})/.exec(hhmm ?? "");
  if (!m) return null;
  const h = Number(m[1]);
  const min = Number(m[2]);
  return h >= 0 && h <= 23 && min >= 0 && min <= 59 ? h * 60 + min : null;
};

export const horario = (hhmm: string | null | undefined) => (hhmm ? hhmm.slice(0, 5) : "");

/**
 * A próxima aula do aluno: a de hoje que ainda não terminou (inclui a que está acontecendo) ou a primeira dos próximos 7 dias.
 * Turma sem horário válido ou sem dias é ignorada; sem nenhuma aula, `null`.
 */
export function proximaAula(turmas: TurmaDoAluno[], agora: Date = new Date()): ProximaAula | null {
  const { weekday, minutes } = brtParts(agora);
  let melhor: { aula: ProximaAula; inicio: number } | null = null;

  for (let d = 0; d <= 7; d++) {
    const dia = (weekday + d) % 7;
    for (const t of turmas) {
      if (!t.weekdays?.includes(dia)) continue;
      const ini = emMinutos(t.start_time);
      if (ini === null) continue;
      const fimBruto = t.end_time ? emMinutos(t.end_time) : null;
      const fim = fimBruto !== null && fimBruto > ini ? fimBruto : ini + DURACAO_PADRAO_MIN;
      // Hoje só vale se a aula ainda não terminou. O dia 7 é o mesmo dia da semana, na semana seguinte (a de hoje já passou).
      if (d === 0 && fim <= minutes) continue;
      const emAndamento = d === 0 && ini <= minutes;
      const cand = { aula: { turma: t, diasAte: d, weekday: dia, emAndamento }, inicio: ini };
      if (!melhor || cand.inicio < melhor.inicio) melhor = cand;
    }
    if (melhor) return melhor.aula; // o dia mais próximo com aula ganha; dentro dele, o horário mais cedo
  }
  return null;
}

export function rotuloProximaAula(p: ProximaAula): string {
  const h = horario(p.turma.start_time);
  if (p.diasAte === 0) return p.emAndamento ? `Acontecendo agora · ${h}` : `Hoje às ${h}`;
  if (p.diasAte === 1) return `Amanhã às ${h}`;
  const nome = WEEKDAYS.find((w) => w.value === p.weekday)?.label ?? "";
  return `${nome} às ${h}`;
}

/** Quantas das datas (`YYYY-MM-DD`) caem no mês de `hojeISO`. */
export function presencasNoMes(datas: string[], hojeISO: string): number {
  const mes = hojeISO.slice(0, 7);
  return datas.filter((d) => typeof d === "string" && d.slice(0, 7) === mes).length;
}
