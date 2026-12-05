import { describe, expect, it } from "vitest";
import { cicloFechou, TEXTOS, texto, type ChaveDeTexto } from "./quest-textos";

const chaves = Object.keys(TEXTOS) as ChaveDeTexto[];

describe("textos Kids e adultos", () => {
  it("toda frase tem as DUAS versões, não vazias", () => {
    expect(chaves.length).toBeGreaterThan(5);
    for (const c of chaves) {
      expect(TEXTOS[c].kids.trim().length, `${c} (kids)`).toBeGreaterThan(0);
      expect(TEXTOS[c].adulto.trim().length, `${c} (adulto)`).toBeGreaterThan(0);
    }
  });

  it("as duas versões são de verdade diferentes (uma lúdica, outra objetiva)", () => {
    for (const c of chaves) expect(TEXTOS[c].kids, c).not.toBe(TEXTOS[c].adulto);
  });

  it("texto() devolve a versão pedida", () => {
    expect(texto("painelTitulo", "kids")).toBe("Bora treinar, campeão!");
    expect(texto("painelTitulo", "adulto")).toBe("Sua jornada na Progressive");
  });

  it("nenhuma frase chama o TOKEN do responsável de senha (regra do jogo) nem usa a palavra em outro sentido", () => {
    for (const c of chaves) {
      expect(TEXTOS[c].kids.toLowerCase(), c).not.toContain("senha");
      expect(TEXTOS[c].adulto.toLowerCase(), c).not.toContain("senha");
    }
  });

  it("textos de criança não usam termos técnicos do sistema", () => {
    const tecnicos = [
      "parâmetro",
      "auditoria",
      "graduação",
      "migration",
      "servidor",
      "banco de dados",
    ];
    for (const c of chaves)
      for (const t of tecnicos) expect(TEXTOS[c].kids.toLowerCase(), `${c}: ${t}`).not.toContain(t);
  });

  it("as frases de criança são curtas e positivas; as de adulto não infantilizam", () => {
    for (const c of chaves) {
      expect(TEXTOS[c].kids.length, `${c} (kids)`).toBeLessThanOrEqual(110);
      expect(TEXTOS[c].adulto.toLowerCase(), `${c} (adulto)`).not.toContain("campeão");
    }
  });

  it("o ciclo fechado: criança recebe a instrução; adulto, a duração configurada (com singular e plural)", () => {
    expect(cicloFechou("kids", 4)).toBe("Seu ciclo fechou! Fale com o professor.");
    expect(cicloFechou("adulto", 4)).toBe("Seu ciclo de 4 meses fechou.");
    expect(cicloFechou("adulto", 1)).toBe("Seu ciclo de 1 mês fechou.");
    expect(cicloFechou("adulto", 6)).toBe("Seu ciclo de 6 meses fechou.");
  });
});
