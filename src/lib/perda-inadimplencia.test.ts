import { describe, expect, it } from "vitest";
import { perdaDaInadimplencia } from "@/lib/perda-inadimplencia";

describe("perdaDaInadimplencia", () => {
  it("alunos × mensalidade × % em atraso, por mês e por ano", () => {
    expect(perdaDaInadimplencia(120, 150, 12)).toEqual({ mes: 2160, ano: 25920 });
  });
  it("arredonda para reais inteiros e nunca fica negativa", () => {
    expect(perdaDaInadimplencia(33, 97, 7).mes).toBe(224);
    expect(perdaDaInadimplencia(0, 150, 12)).toEqual({ mes: 0, ano: 0 });
  });
});
