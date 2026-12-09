import { describe, expect, it } from "vitest";
import { corDaFaixa3D, ehPecaDaFaixa } from "./frenzy-3d";

describe("frenzy-3d", () => {
  it("reconhece a peça da faixa pelo nome, sem diferenciar maiúsculas", () => {
    expect(ehPecaDaFaixa("Faixa_Material")).toBe(true);
    expect(ehPecaDaFaixa("BELT")).toBe(true);
    expect(ehPecaDaFaixa("kimono")).toBe(false);
    expect(ehPecaDaFaixa(null)).toBe(false);
  });
  it("usa a cor real da faixa", () => {
    expect(corDaFaixa3D("azul")).toBe("#1D4ED8");
  });
});
