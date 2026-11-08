import { describe, expect, it } from "vitest";
import { dataCsv, paraCsv, reais } from "./csv";

describe("paraCsv", () => {
  it("usa ; , BOM e vírgula decimal", () => {
    const t = paraCsv(["Aluno", "Valor"], [["Ana", 49.5], ["Bia", 495]]);
    expect(t.startsWith("﻿")).toBe(true);
    expect(t).toBe("﻿Aluno;Valor\r\nAna;49,5\r\nBia;495\r\n");
  });
  it("escapa aspas, ponto e vírgula e quebra de linha", () => {
    const t = paraCsv(["a"], [['diz "oi"; tchau'], ["linha1\nlinha2"]]);
    expect(t).toContain('"diz ""oi""; tchau"');
    expect(t).toContain("linha1 linha2");
  });
  it("neutraliza fórmulas", () => {
    const t = paraCsv(["a"], [["=1+1"], ["+cmd"], ["-2"], ["@x"], ["normal"]]);
    expect(t).toContain("'=1+1");
    expect(t).toContain("'+cmd");
    expect(t).toContain("'-2");
    expect(t).toContain("'@x");
    expect(t).toContain("\r\nnormal\r\n");
  });
  it("nulos e indefinidos viram célula vazia", () => {
    expect(paraCsv(["a", "b"], [[null, undefined]])).toBe("﻿a;b\r\n;\r\n");
  });
  it("100 linhas", () => {
    const t = paraCsv(["n"], Array.from({ length: 100 }, (_, i) => [i + 1]));
    expect(t.trim().split("\r\n")).toHaveLength(101);
  });
});

describe("auxiliares", () => {
  it("reais e data", () => {
    expect(reais("49.5")).toBe(49.5);
    expect(reais(null)).toBe(0);
    expect(dataCsv("2027-02-10")).toBe("10/02/2027");
    expect(dataCsv("2027-02-10T12:00:00-03:00")).toBe("10/02/2027");
    expect(dataCsv(null)).toBe("");
  });
});
