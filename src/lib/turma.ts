/** Regras puras do cadastro de turmas (tela /turmas). */

export type FaixaDeIdade = "adult" | "kids";

export type TurmaForm = {
  name: string;
  weekdays: number[];
  start_time: string;
  end_time: string;
  age_group: FaixaDeIdade;
  teacher_id: string;
  active: boolean;
};

export const TURMA_VAZIA: TurmaForm = {
  name: "",
  weekdays: [],
  start_time: "",
  end_time: "",
  age_group: "adult",
  teacher_id: "",
  active: true,
};

/** Mensagem do primeiro problema do formulário, ou `null` quando pode gravar. */
export function erroDaTurma(f: TurmaForm): string | null {
  if (f.name.trim().length < 3) return "Dê um nome à turma (mínimo 3 letras).";
  if (!f.weekdays.length) return "Escolha pelo menos um dia da semana.";
  if (!f.start_time) return "Informe o horário de início.";
  if (f.end_time && f.end_time <= f.start_time) return "O término precisa ser depois do início.";
  return null;
}

/** Linha pronta para `classes`. A academia é preenchida pelo banco. */
export function linhaDaTurma(f: TurmaForm) {
  return {
    name: f.name.trim(),
    weekdays: [...f.weekdays].sort((a, b) => a - b),
    start_time: f.start_time,
    end_time: f.end_time || null,
    age_group: f.age_group,
    teacher_id: f.teacher_id || null,
    active: f.active,
  };
}
