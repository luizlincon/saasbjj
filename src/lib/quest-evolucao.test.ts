import { describe, expect, it } from "vitest";
import { pontuar } from "./ranking";
import { calcularEvolucao, META_SUGERIDA, mesAnterior, metaValida } from "./quest-evolucao";

const HOJE = "2026-12-10";

describe("metaValida", () => {
  it("aceita só inteiro de 1 a 31", () => {
    expect(metaValida(12)).toBe(12);
    expect(metaValida(1)).toBe(1);
    expect(metaValida(31)).toBe(31);
    expect(metaValida(0)).toBeNull();
    expect(metaValida(32)).toBeNull();
    expect(metaValida(7.5)).toBeNull();
    expect(metaValida("12")).toBeNull();
    expect(metaValida(null)).toBeNull();
    expect(metaValida(Number.NaN)).toBeNull();
  });
});

describe("mesAnterior", () => {
  it("volta um mês e cruza o ano", () => {
    expect(mesAnterior("2026-12")).toBe("2026-11");
    expect(mesAnterior("2026-01")).toBe("2025-12");
    expect(mesAnterior("2026-03")).toBe("2026-02");
  });
});

describe("calcularEvolucao", () => {
  const datas = [
    "2026-11-03",
    "2026-11-05",
    "2026-11-09",
    "2026-11-20",
    "2026-12-01",
    "2026-12-03",
    "2026-12-08",
  ];

  it("presenças do mês, meta e quanto falta", () => {
    const e = calcularEvolucao(datas, HOJE, 8);
    expect(e.mes).toBe("2026-12");
    expect(e.presencasNoMes).toBe(3);
    expect(e.meta).toBe(8);
    expect(e.percentualDaMeta).toBe(37);
    expect(e.faltamParaMeta).toBe(5);
  });

  it("compara com o mês anterior até o MESMO dia (justo no meio do mês)", () => {
    const e = calcularEvolucao(datas, HOJE, 8);
    // novembro até o dia 10: 03, 05, 09 = 3 (o dia 20 ainda não conta); total de novembro = 4
    expect(e.mesAnteriorAteHoje).toBe(3);
    expect(e.mesAnteriorTotal).toBe(4);
    expect(e.diferenca).toBe(0);
    expect(e.tendencia).toBe("estavel");
  });

  it("tendência sobe e desce conforme a diferença", () => {
    expect(calcularEvolucao([...datas, "2026-12-09"], HOJE, null).tendencia).toBe("subindo");
    expect(
      calcularEvolucao(["2026-11-03", "2026-11-05", "2026-11-09", "2026-12-01"], HOJE, null)
        .tendencia,
    ).toBe("descendo");
  });

  it("sem meta escolhida: sem percentual e com a sugestão", () => {
    const e = calcularEvolucao(datas, HOJE, null);
    expect(e.meta).toBeNull();
    expect(e.percentualDaMeta).toBeNull();
    expect(e.faltamParaMeta).toBeNull();
    expect(e.metaSugerida).toBe(META_SUGERIDA);
    expect(META_SUGERIDA).toBe(12);
  });

  it("meta batida: 100% e nada falta; meta inválida é tratada como sem meta", () => {
    const e = calcularEvolucao(datas, HOJE, 2);
    expect(e.percentualDaMeta).toBe(100);
    expect(e.faltamParaMeta).toBe(0);
    expect(calcularEvolucao(datas, HOJE, 99).meta).toBeNull();
  });

  it("histórico de 6 meses do mais antigo ao atual, com 0 nos meses sem treino", () => {
    const e = calcularEvolucao(datas, HOJE, null);
    expect(e.historico.map((h) => h.mes)).toEqual([
      "2026-07",
      "2026-08",
      "2026-09",
      "2026-10",
      "2026-11",
      "2026-12",
    ]);
    expect(e.historico.map((h) => h.presencas)).toEqual([0, 0, 0, 0, 4, 3]);
  });

  it("histórico cruza o ano", () => {
    const e = calcularEvolucao(["2025-12-10", "2026-01-05"], "2026-02-10", null);
    expect(e.historico.map((h) => h.mes)).toEqual([
      "2025-09",
      "2025-10",
      "2025-11",
      "2025-12",
      "2026-01",
      "2026-02",
    ]);
    expect(e.historico.map((h) => h.presencas)).toEqual([0, 0, 0, 1, 1, 0]);
    // janeiro vs fevereiro no dia 10: 05/01 conta
    expect(e.mesAnteriorAteHoje).toBe(1);
  });

  it("melhor mês: o de mais presenças (o mais recente no empate)", () => {
    expect(calcularEvolucao(datas, HOJE, null).melhorMes).toEqual({ mes: "2026-11", presencas: 4 });
    expect(calcularEvolucao(["2026-10-01", "2026-11-01"], HOJE, null).melhorMes).toEqual({
      mes: "2026-11",
      presencas: 1,
    });
    expect(calcularEvolucao([], HOJE, null).melhorMes).toBeNull();
  });

  it("duas presenças no mesmo dia contam uma; datas inválidas não contam", () => {
    const e = calcularEvolucao(["2026-12-01", "2026-12-01", "lixo", "2026-13-40"], HOJE, null);
    expect(e.presencasNoMes).toBe(1);
  });

  it("aluno sem presenças: tudo zerado, sem quebrar", () => {
    const e = calcularEvolucao([], HOJE, 12);
    expect(e).toMatchObject({
      presencasNoMes: 0,
      percentualDaMeta: 0,
      faltamParaMeta: 12,
      mesAnteriorAteHoje: 0,
      diferenca: 0,
      tendencia: "estavel",
    });
  });
});

describe("a meta individual nunca mexe nos pontos do ranking", () => {
  it("os pontos saem só das presenças: mudar a meta não muda nada", () => {
    const datas = ["2026-12-01", "2026-12-02", "2026-12-03", "2026-12-08"];
    const antes = pontuar(datas).reduce((t, e) => t + e.pontos, 0);
    for (const meta of [null, 1, 12, 31]) {
      calcularEvolucao(datas, HOJE, meta);
      expect(pontuar(datas).reduce((t, e) => t + e.pontos, 0)).toBe(antes);
    }
  });
});
