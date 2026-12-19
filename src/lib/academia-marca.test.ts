import { describe, expect, it } from "vitest";
import { limparMarca } from "./academia-marca";

describe("limparMarca", () => {
  it("normaliza nome e cor, logo vazio vira null", () => {
    expect(limparMarca({ nome: "  Gracie   Norte ", logoUrl: " ", corPrimaria: "#B91C1C" })).toEqual({ nome: "Gracie Norte", logoUrl: null, corPrimaria: "#b91c1c" });
  });
  it("recusa nome curto, logo sem https e cor fora do formato", () => {
    expect(() => limparMarca({ nome: "ab" })).toThrow(/nome/);
    expect(() => limparMarca({ nome: "Academia", logoUrl: "http://x.com/a.png" })).toThrow(/https/);
    expect(() => limparMarca({ nome: "Academia", logoUrl: "javascript:alert(1)" })).toThrow(/https/);
    expect(() => limparMarca({ nome: "Academia", corPrimaria: "vermelho" })).toThrow(/cor/);
  });
});
