import { describe, expect, it } from "vitest";
import { precisaRenovar } from "./terminal-token-cliente";

const VALIDADE = 43200; // 12 h

describe("precisaRenovar", () => {
  const emitidoEm = 1_000_000;
  const expiraEm = emitidoEm + VALIDADE;

  it("token_recem_emitido_nao_renova", () => {
    expect(precisaRenovar(expiraEm, emitidoEm, VALIDADE)).toBe(false);
  });

  it("renova_a_partir_de_80_por_cento_da_validade", () => {
    const aos80 = emitidoEm + VALIDADE * 0.8;
    expect(precisaRenovar(expiraEm, aos80 - 1, VALIDADE)).toBe(false);
    expect(precisaRenovar(expiraEm, aos80, VALIDADE)).toBe(true);
  });

  it("token_vencido_renova", () => {
    expect(precisaRenovar(expiraEm, expiraEm + 10, VALIDADE)).toBe(true);
  });
});
