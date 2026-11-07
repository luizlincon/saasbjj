import { describe, expect, it } from "vitest";
import { rotuloSituacao, situacaoRecado } from "./situacao";

const AGORA = new Date("2026-11-10T15:00:00Z");
const r = (sobre: Partial<{ ativo: boolean; inicio: string; fim: string }> = {}) => ({
  ativo: true,
  inicio: "2026-11-10T00:00:00Z",
  fim: "2026-11-20T00:00:00Z",
  ...sobre,
});

describe("situacaoRecado", () => {
  it("vigente dentro do período", () => {
    expect(situacaoRecado(r(), AGORA)).toBe("vigente");
  });
  it("agendado antes do início", () => {
    expect(situacaoRecado(r({ inicio: "2026-11-11T00:00:00Z" }), AGORA)).toBe("agendado");
  });
  it("encerrado a partir do fim (exclusivo)", () => {
    expect(situacaoRecado(r({ fim: AGORA.toISOString() }), AGORA)).toBe("encerrado");
    expect(
      situacaoRecado(r({ fim: "2026-11-01T00:00:00Z", inicio: "2026-10-01T00:00:00Z" }), AGORA),
    ).toBe("encerrado");
  });
  it("início exato já é vigente", () => {
    expect(situacaoRecado(r({ inicio: AGORA.toISOString() }), AGORA)).toBe("vigente");
  });
  it("desativado vence qualquer período", () => {
    expect(situacaoRecado(r({ ativo: false }), AGORA)).toBe("desativado");
    expect(situacaoRecado(r({ ativo: false, fim: "2026-11-01T00:00:00Z" }), AGORA)).toBe(
      "desativado",
    );
  });
});

describe("rotuloSituacao", () => {
  it("dá texto e tom para cada situação", () => {
    expect(rotuloSituacao("vigente")).toEqual({ texto: "Vigente", tom: "ok" });
    expect(rotuloSituacao("agendado")).toEqual({ texto: "Agendado", tom: "aviso" });
    expect(rotuloSituacao("encerrado")).toEqual({ texto: "Encerrado", tom: "neutro" });
    expect(rotuloSituacao("desativado")).toEqual({ texto: "Desativado", tom: "neutro" });
  });
});
