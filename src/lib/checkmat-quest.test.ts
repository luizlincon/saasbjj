import { describe, expect, it } from "vitest";
import { gasDasPresencas, gasNovo, nivelDeGas, perfilDoQuest, presencasDoMes, rotuloOrigem, sequenciaDeSemanas, tabelaAusente } from "./checkmat-quest";

describe("perfilDoQuest", () => {
  const base = { papeis: ["student"], idade: 10, temAlunoProprio: true, temDependentes: false };
  it("equipe vence a idade", () => {
    expect(perfilDoQuest({ ...base, papeis: ["admin", "student"] })).toBe("administrador");
    expect(perfilDoQuest({ ...base, papeis: ["admin_master"] })).toBe("administrador");
    expect(perfilDoQuest({ ...base, papeis: ["teacher"] })).toBe("professor");
  });
  it("responsável só com dependentes e sem cadastro de aluno", () => {
    expect(perfilDoQuest({ ...base, temAlunoProprio: false, temDependentes: true })).toBe("responsavel");
    expect(perfilDoQuest({ ...base, idade: 40, temDependentes: true })).toBe("adulto");
  });
  it("kids até 15, adulto a partir de 16", () => {
    expect(perfilDoQuest({ ...base, idade: 15 })).toBe("kids");
    expect(perfilDoQuest({ ...base, idade: 16 })).toBe("adulto");
    expect(perfilDoQuest({ ...base, idade: null })).toBe("kids");
  });
});

describe("GÁS e nível", () => {
  it("10 GÁS por presença, nunca negativo", () => {
    expect(gasDasPresencas(0)).toBe(0);
    expect(gasDasPresencas(3)).toBe(30);
    expect(gasDasPresencas(-4)).toBe(0);
  });
  it("níveis crescentes: 1 (0), 2 (50), 3 (150), 4 (300)", () => {
    expect(nivelDeGas(0).nivel).toBe(1);
    expect(nivelDeGas(49).nivel).toBe(1);
    expect(nivelDeGas(50).nivel).toBe(2);
    expect(nivelDeGas(149).nivel).toBe(2);
    expect(nivelDeGas(150).nivel).toBe(3);
    expect(nivelDeGas(300).nivel).toBe(4);
  });
  it("progresso dentro do nível", () => {
    const n = nivelDeGas(100); // nível 2 vai de 50 a 150
    expect(n).toMatchObject({ nivel: 2, noNivel: 50, paraProximo: 100 });
    expect(n.progresso).toBeCloseTo(0.5);
  });
});

describe("sequenciaDeSemanas", () => {
  // 2026-12-04 é sexta; a semana vai de 2026-11-30 a 2026-12-06.
  it("conta semanas seguidas até a atual", () => {
    expect(sequenciaDeSemanas(["2026-12-02", "2026-11-24", "2026-11-17"], "2026-12-04")).toBe(3);
  });
  it("semana atual sem treino ainda não quebra a sequência", () => {
    expect(sequenciaDeSemanas(["2026-11-24", "2026-11-17"], "2026-12-04")).toBe(2);
  });
  it("uma semana vazia no meio quebra", () => {
    expect(sequenciaDeSemanas(["2026-12-02", "2026-11-17"], "2026-12-04")).toBe(1);
  });
  it("sem presença ou datas inválidas: zero", () => {
    expect(sequenciaDeSemanas([], "2026-12-04")).toBe(0);
    expect(sequenciaDeSemanas(["lixo"], "2026-12-04")).toBe(0);
    expect(sequenciaDeSemanas(["2026-12-02"], "invalida")).toBe(0);
  });
  it("duas aulas na mesma semana contam uma semana só", () => {
    expect(sequenciaDeSemanas(["2026-12-01", "2026-12-03"], "2026-12-04")).toBe(1);
  });
});

describe("presencasDoMes", () => {
  it("conta cada registro do mês", () => {
    expect(presencasDoMes(["2026-12-01", "2026-12-01", "2026-11-30", "x"], "2026-12")).toBe(2);
  });
});

describe("extrato de GÁS", () => {
  it("gasNovo: primeira visita não comemora; depois só o que entrou", () => {
    expect(gasNovo(30, null)).toBe(0);
    expect(gasNovo(40, 30)).toBe(10);
    expect(gasNovo(30, 30)).toBe(0);
    expect(gasNovo(20, 30)).toBe(0);
  });
  it("rotuloOrigem conhece as origens e não quebra com uma nova", () => {
    expect(rotuloOrigem("presenca")).toBe("Presença");
    expect(rotuloOrigem("estorno")).toBe("Estorno");
    expect(rotuloOrigem("qualquer")).toBe("Lançamento");
  });
  it("tabelaAusente reconhece migration pendente e nada além", () => {
    expect(tabelaAusente({ code: "PGRST205" })).toBe(true);
    expect(tabelaAusente({ code: "42P01" })).toBe(true);
    expect(tabelaAusente({ code: "23505" })).toBe(false);
    expect(tabelaAusente(null)).toBe(false);
  });
});
