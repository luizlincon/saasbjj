import { describe, expect, it } from "vitest";
import { escolherTurma, type TurmaNaJanela } from "./turma";

const kids18: TurmaNaJanela = { id: "k18", age_group: "kids", inicio: 18 * 60 };
const kids19: TurmaNaJanela = { id: "k19", age_group: "kids", inicio: 19 * 60 };
const adulto20: TurmaNaJanela = { id: "a20", age_group: "adult", inicio: 20 * 60 };

const escolher = (o: Partial<Parameters<typeof escolherTurma>[0]> & { turmas: TurmaNaJanela[] }) =>
  escolherTurma({ vinculos: [], studentId: "s1", idade: 30, minutos: 19 * 60 + 40, ...o });

describe("escolherTurma", () => {
  it("uma turma só: é ela", () => {
    expect(escolher({ turmas: [adulto20] })).toEqual({ tipo: "ok", turma: adulto20 });
  });

  it("adulto chegando 19:40 (Kids 19h ainda na janela e adulto 20h abrindo): fica com o adulto, sem recepção", () => {
    expect(escolher({ turmas: [kids19, adulto20], idade: 34 })).toEqual({ tipo: "ok", turma: adulto20 });
  });

  it("criança no mesmo horário: fica com o Kids", () => {
    expect(escolher({ turmas: [kids19, adulto20], idade: 9 })).toEqual({ tipo: "ok", turma: kids19 });
  });

  it("16 anos já é adulto", () => {
    expect(escolher({ turmas: [kids19, adulto20], idade: 16 })).toEqual({ tipo: "ok", turma: adulto20 });
  });

  it("dois Kids na janela (18h terminando, 19h abrindo): vence o que começa mais perto de agora", () => {
    expect(escolher({ turmas: [kids18, kids19], idade: 9, minutos: 18 * 60 + 45 })).toEqual({ tipo: "ok", turma: kids19 });
    expect(escolher({ turmas: [kids18, kids19], idade: 9, minutos: 18 * 60 + 20 })).toEqual({ tipo: "ok", turma: kids18 });
  });

  it("sem data de nascimento não filtra por público: decide pelo horário", () => {
    expect(escolher({ turmas: [kids19, adulto20], idade: null, minutos: 19 * 60 + 40 })).toEqual({ tipo: "ok", turma: adulto20 });
    expect(escolher({ turmas: [kids19, adulto20], idade: null, minutos: 19 * 60 + 10 })).toEqual({ tipo: "ok", turma: kids19 });
  });

  it("aluno vinculado a uma delas fica com ela, mesmo contra o público e o horário", () => {
    expect(escolher({ turmas: [kids19, adulto20], idade: 34, vinculos: [{ class_id: "k19", student_id: "s1" }] })).toEqual({ tipo: "ok", turma: kids19 });
  });

  it("turma com vinculados recusa quem não é vinculado; a aberta recebe", () => {
    const r = escolher({ turmas: [kids19, adulto20], idade: 34, vinculos: [{ class_id: "a20", student_id: "outro" }] });
    expect(r).toEqual({ tipo: "ok", turma: kids19 });
  });

  it("só restrita e aluno fora dela: não matriculado", () => {
    expect(escolher({ turmas: [adulto20], vinculos: [{ class_id: "a20", student_id: "outro" }] })).toEqual({ tipo: "nao_matriculado" });
    expect(escolher({ turmas: [kids19, adulto20], vinculos: [{ class_id: "a20", student_id: "x" }, { class_id: "k19", student_id: "y" }] })).toEqual({ tipo: "nao_matriculado" });
  });

  it("duas turmas do mesmo público começando no mesmo minuto: ambígua (único caso que ainda vai à recepção)", () => {
    const a = { id: "a", age_group: "adult", inicio: 1200 };
    const b = { id: "b", age_group: "adult", inicio: 1200 };
    expect(escolher({ turmas: [a, b], idade: 30, minutos: 1190 })).toEqual({ tipo: "ambigua" });
  });
});
