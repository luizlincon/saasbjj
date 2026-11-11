import { describe, expect, it } from "vitest";
import { agendarAvisos, chaveOcupacao, diaTexto, gerarGrade, instanteDoInicio, type TurmaGrade } from "./experimental";

const T = (o: Partial<TurmaGrade>): TurmaGrade => ({ id: "t1", name: "Jiu-Jitsu Adulto", weekdays: [1, 3, 5], start_time: "20:00:00", end_time: "21:30:00", age_group: "adult", ...o });
// Segunda 2026-11-09, 10:00 em Brasília
const AGORA = new Date("2026-11-09T13:00:00Z");
const HOJE = "2026-11-09";

describe("instanteDoInicio", () => {
  it("20h de Brasília = 23h UTC", () => expect(instanteDoInicio("2026-11-09", "20:00").toISOString()).toBe("2026-11-09T23:00:00.000Z"));
});

describe("gerarGrade", () => {
  it("lista só os dias da turma, em ordem, e separa adulto de kids", () => {
    const turmas = [T({}), T({ id: "k1", name: "Kids", weekdays: [2, 4], start_time: "18:00:00", end_time: "19:00:00", age_group: "kids" })];
    const adulto = gerarGrade({ turmas, tipo: "adulto", hoje: HOJE, agora: AGORA, dias: 6 });
    expect(adulto.map((a) => a.data)).toEqual(["2026-11-09", "2026-11-11", "2026-11-13"]);
    expect(adulto.every((a) => a.turma === "Jiu-Jitsu Adulto")).toBe(true);
    const kids = gerarGrade({ turmas, tipo: "kids", hoje: HOJE, agora: AGORA, dias: 6 });
    expect(kids.map((a) => `${a.data} ${a.inicio}`)).toEqual(["2026-11-10 18:00", "2026-11-12 18:00"]);
  });

  it("não oferece aula que começa em menos de 2 h", () => {
    const turmas = [T({ start_time: "11:30:00" }), T({ id: "t2", start_time: "12:30:00" })];
    const g = gerarGrade({ turmas, tipo: "adulto", hoje: HOJE, agora: AGORA, dias: 0 });
    expect(g.map((a) => a.inicio)).toEqual(["12:30"]); // 11:30 é daqui a 1h30
  });

  it("aula que já passou hoje não aparece", () => {
    const g = gerarGrade({ turmas: [T({ start_time: "08:00:00" })], tipo: "adulto", hoje: HOJE, agora: AGORA, dias: 0 });
    expect(g).toEqual([]);
  });

  it("vagas descontam as experimentais já marcadas; lotada fica com 0", () => {
    const ocupacao = { [chaveOcupacao("t1", "2026-11-09")]: 2, [chaveOcupacao("t1", "2026-11-11")]: 9 };
    const g = gerarGrade({ turmas: [T({})], tipo: "adulto", hoje: HOJE, agora: AGORA, ocupacao, dias: 3 });
    expect(g.map((a) => [a.data, a.vagas])).toEqual([["2026-11-09", 3], ["2026-11-11", 0]]);
  });

  it("dias fechados saem da grade", () => {
    const g = gerarGrade({ turmas: [T({})], tipo: "adulto", hoje: HOJE, agora: AGORA, fechados: new Set(["2026-11-11"]), dias: 3 });
    expect(g.map((a) => a.data)).toEqual(["2026-11-09"]);
  });

  it("turma sem faixa etária é adulta", () => {
    expect(gerarGrade({ turmas: [T({ age_group: null })], tipo: "adulto", hoje: HOJE, agora: AGORA, dias: 0 })).toHaveLength(1);
    expect(gerarGrade({ turmas: [T({ age_group: null })], tipo: "kids", hoje: HOJE, agora: AGORA, dias: 0 })).toHaveLength(0);
  });

  it("vira de mês certo", () => {
    const g = gerarGrade({ turmas: [T({ weekdays: [0, 1, 2, 3, 4, 5, 6] })], tipo: "adulto", hoje: "2026-11-29", agora: new Date("2026-11-29T10:00:00Z"), dias: 3 });
    expect(g.map((a) => a.data)).toEqual(["2026-11-29", "2026-11-30", "2026-12-01", "2026-12-02"]);
  });
});

describe("diaTexto", () => {
  it("dia da semana e data", () => expect(diaTexto("2026-11-10")).toBe("terça-feira, 10/11"));
});

describe("agendarAvisos", () => {
  it("lembrete 1h antes e 'como foi' no dia seguinte às 10h de Brasília", () => {
    const inicio = instanteDoInicio("2026-11-11", "20:00");
    const a = agendarAvisos(inicio, AGORA);
    expect(a.lembreteEm?.toISOString()).toBe("2026-11-11T22:00:00.000Z"); // 19h BRT
    expect(a.posEm.toISOString()).toBe("2026-11-12T13:00:00.000Z"); // 10h BRT do dia 12
  });
  it("marcada com menos de 1h de antecedência: sem lembrete", () => {
    const inicio = new Date(AGORA.getTime() + 40 * 60_000);
    expect(agendarAvisos(inicio, AGORA).lembreteEm).toBeNull();
  });
  it("aula tarde da noite: o 'como foi' continua no dia civil seguinte (Brasília)", () => {
    const inicio = instanteDoInicio("2026-11-30", "21:30"); // 00:30 UTC de 01/12
    expect(agendarAvisos(inicio, AGORA).posEm.toISOString()).toBe("2026-12-01T13:00:00.000Z");
  });
});
