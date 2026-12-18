import { describe, expect, it } from "vitest";
import { academiaPodeOperar, academiaSomenteLeitura, slugDaAcademia, slugValido } from "./academia";

describe("slugDaAcademia", () => {
  it("tira acento, espaço e símbolo", () => {
    expect(slugDaAcademia("Gracie Barra — Centro")).toBe("gracie-barra-centro");
    expect(slugDaAcademia("  Jiu-Jítsu São José!! ")).toBe("jiu-jitsu-sao-jose");
  });
  it("corta em 50 sem deixar hífen no fim", () => {
    const s = slugDaAcademia("a".repeat(49) + " b");
    expect(s.length).toBeLessThanOrEqual(50);
    expect(s.endsWith("-")).toBe(false);
  });
  it("o resultado de um nome normal é um slug válido", () => {
    expect(slugValido(slugDaAcademia("FlowFight Academy"))).toBe(true);
  });
});

describe("slugValido", () => {
  it.each(["a", "-a", "a-", "a--b", "A-b", "a b", "", "x".repeat(51)])("recusa %j", (s) => {
    expect(slugValido(s)).toBe(false);
  });
  it.each(["ab", "progressive", "gb-centro-2"])("aceita %j", (s) => {
    expect(slugValido(s)).toBe(true);
  });
});

describe("academiaPodeOperar", () => {
  const agora = new Date("2026-12-18T12:00:00Z");
  it("ativa e inadimplente operam", () => {
    expect(academiaPodeOperar({ status: "ativa", trialAte: null }, agora)).toBe(true);
    expect(academiaPodeOperar({ status: "inadimplente", trialAte: null }, agora)).toBe(true);
  });
  it("trial vale até o prazo", () => {
    expect(academiaPodeOperar({ status: "trial", trialAte: "2026-12-19T00:00:00Z" }, agora)).toBe(true);
    expect(academiaPodeOperar({ status: "trial", trialAte: "2026-12-18T11:59:59Z" }, agora)).toBe(false);
  });
  it("suspensa e cancelada ficam só para leitura", () => {
    expect(academiaSomenteLeitura({ status: "suspensa", trialAte: null }, agora)).toBe(true);
    expect(academiaSomenteLeitura({ status: "cancelada", trialAte: null }, agora)).toBe(true);
    expect(academiaSomenteLeitura({ status: "ativa", trialAte: null }, agora)).toBe(false);
  });
});
