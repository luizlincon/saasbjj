import { describe, expect, it } from "vitest";
import { dataMenosDias, diasEntre, dentroDaJanelaDeAusencia, DIAS_DE_AUSENCIA } from "./ausencia";

describe("diasEntre", () => {
  it("conta_dias_de_calendario", () => {
    expect(diasEntre("2026-11-03", "2026-11-03")).toBe(0);
    expect(diasEntre("2026-10-27", "2026-11-03")).toBe(7);
    expect(diasEntre("2026-10-26", "2026-11-03")).toBe(8);
  });
  it("atravessa_mes_ano_e_bissexto", () => {
    expect(diasEntre("2025-12-31", "2026-01-01")).toBe(1);
    expect(diasEntre("2028-02-28", "2028-03-01")).toBe(2);
  });
  it("data_final_anterior_da_negativo", () => {
    expect(diasEntre("2026-11-03", "2026-11-01")).toBe(-2);
  });
});

describe("dataMenosDias", () => {
  it("volta_dias_atravessando_mes_e_ano", () => {
    expect(dataMenosDias("2026-11-03", 7)).toBe("2026-10-27");
    expect(dataMenosDias("2026-01-03", 7)).toBe("2025-12-27");
  });
});

describe("dentroDaJanelaDeAusencia (08:00 a 09:00 de Brasilia)", () => {
  it("o_limite_do_dia_e_7", () => {
    expect(DIAS_DE_AUSENCIA).toBe(7);
  });
  it("08_00_abre_e_08_59_ainda_vale", () => {
    expect(dentroDaJanelaDeAusencia(new Date("2026-11-03T11:00:00Z"))).toBe(true); // 08:00 BRT
    expect(dentroDaJanelaDeAusencia(new Date("2026-11-03T11:59:00Z"))).toBe(true); // 08:59 BRT
  });
  it("07_59_e_09_00_ficam_de_fora", () => {
    expect(dentroDaJanelaDeAusencia(new Date("2026-11-03T10:59:00Z"))).toBe(false); // 07:59 BRT
    expect(dentroDaJanelaDeAusencia(new Date("2026-11-03T12:00:00Z"))).toBe(false); // 09:00 BRT
  });
  it("usa_brasilia_e_nao_utc", () => {
    expect(dentroDaJanelaDeAusencia(new Date("2026-11-03T08:30:00Z"))).toBe(false); // 05:30 BRT
  });
});
