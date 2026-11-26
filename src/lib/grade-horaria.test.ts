import { describe, expect, it } from "vitest";
import { aulasDoDia, horaCurta, montarGrade, type TurmaPublica } from "./grade-horaria";

const T = (o: Partial<TurmaPublica>): TurmaPublica => ({ name: "Jiu-Jitsu Adulto — Kimono", weekdays: [1, 3, 5], start_time: "08:00:00", end_time: "09:30:00", age_group: "adult", ...o });

describe("horaCurta", () => {
  it("minuto zero some", () => {
    expect(horaCurta("08:00:00")).toBe("8h");
    expect(horaCurta("09:30:00")).toBe("9h30");
    expect(horaCurta("17:45:00")).toBe("17h45");
  });
});

describe("montarGrade", () => {
  it("junta as turmas por horário e dia, com o nome cadastrado", () => {
    const g = montarGrade([
      T({}),
      T({ name: "Grappling Adulto — Sem Kimono", weekdays: [2, 4], start_time: "20:00:00", end_time: "21:30:00" }),
      T({ start_time: "20:00:00", end_time: "21:30:00" }),
      T({ name: "Kids", weekdays: [1, 3, 5], start_time: "09:30:00", end_time: "10:30:00", age_group: "kids" }),
    ]);
    expect(g.map((x) => x.titulo)).toEqual(["Adulto", "Kids e Teens"]);
    const adulto = g[0]!;
    expect(adulto.dias).toEqual(["Segunda", "Terça", "Quarta", "Quinta", "Sexta"]);
    expect(adulto.linhas.map((l) => l.hora)).toEqual(["8h – 9h30", "20h – 21h30"]);
    expect(adulto.linhas[1]!.aulas).toEqual(["Jiu-Jitsu Adulto — Kimono", "Grappling Adulto — Sem Kimono", "Jiu-Jitsu Adulto — Kimono", "Grappling Adulto — Sem Kimono", "Jiu-Jitsu Adulto — Kimono"]);
    expect(adulto.linhas[0]!.aulas).toEqual(["Jiu-Jitsu Adulto — Kimono", null, "Jiu-Jitsu Adulto — Kimono", null, "Jiu-Jitsu Adulto — Kimono"]);
    expect(g[1]!.dias).toEqual(["Segunda", "Quarta", "Sexta"]);
  });
  it("só mostra o sábado quando existe turma no sábado; sem turmas, sem grade", () => {
    expect(montarGrade([T({ weekdays: [6] })])[0]!.dias).toEqual(["Sábado"]);
    expect(montarGrade([])).toEqual([]);
    expect(montarGrade([T({ weekdays: [] })])).toEqual([]);
  });
  it("lista do celular: só os dias com aula, em ordem de horário", () => {
    const g = montarGrade([T({}), T({ start_time: "20:00:00", end_time: "21:30:00" })]);
    expect(aulasDoDia(g[0]!, 0).map((a) => a.hora)).toEqual(["8h – 9h30", "20h – 21h30"]);
  });
});
