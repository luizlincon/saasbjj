import { describe, expect, it } from "vitest";
import { BONUS_MES, BONUS_SEMANA, META_MENSAL, META_SEMANAL, PONTOS_POR_AULA } from "./ranking";
import { PASSOS_DO_TUTORIAL } from "./ranking-tutorial";

describe("tutorial do ranking", () => {
  const todos = PASSOS_DO_TUTORIAL.map((p) => p.texto).join(" ");

  it("tem passos completos, cada um com peça, título e texto", () => {
    expect(PASSOS_DO_TUTORIAL.length).toBeGreaterThanOrEqual(5);
    for (const p of PASSOS_DO_TUTORIAL) {
      expect(p.peca).not.toBe("");
      expect(p.titulo).not.toBe("");
      expect(p.texto.length).toBeGreaterThan(20);
    }
  });

  it("os números do texto são os da regra de pontos", () => {
    expect(todos).toContain(`${PONTOS_POR_AULA} troféus`);
    expect(todos).toContain(`${META_SEMANAL} aulas`);
    expect(todos).toContain(`+${BONUS_SEMANA}`);
    expect(todos).toContain(`${META_MENSAL} aulas`);
    expect(todos).toContain(`+${BONUS_MES}`);
  });

  it("cita todas as ligas", () => {
    for (const nome of ["Peão", "Cavalo", "Bispo", "Torre", "Dama", "Rei"]) expect(todos).toContain(nome);
  });
});
