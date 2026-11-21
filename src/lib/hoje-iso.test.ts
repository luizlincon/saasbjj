import { describe, expect, it } from "vitest";
import { hojeISO, toISODate } from "./format";

describe("hojeISO", () => {
  it("as_23h17_em_brasilia_ainda_e_o_mesmo_dia_mesmo_com_o_utc_no_dia_seguinte", () => {
    const instante = new Date("2026-11-08T02:17:48Z"); // 23:17 de sábado em Brasília
    expect(hojeISO(instante)).toBe("2026-11-07");
    expect(toISODate(instante)).toBe("2026-11-08"); // o comportamento antigo errava o dia
  });

  it("de_manha_em_brasilia_e_o_mesmo_dia_do_utc", () => {
    expect(hojeISO(new Date("2026-11-09T11:00:00Z"))).toBe("2026-11-09"); // 08:00 BRT
  });

  it("virada_de_meia_noite_em_brasilia", () => {
    expect(hojeISO(new Date("2026-11-09T02:59:59Z"))).toBe("2026-11-08"); // 23:59:59 BRT
    expect(hojeISO(new Date("2026-11-09T03:00:00Z"))).toBe("2026-11-09"); // 00:00:00 BRT
  });
});

describe("daysBetween (dias civis de Brasília)", () => {
  it("vencida ontem conta 1 dia mesmo de manhã", async () => {
    const { daysBetween } = await import("./format");
    expect(daysBetween("2026-11-20", new Date("2026-11-21T11:00:00Z"))).toBe(1); // 08h em Brasília
    expect(daysBetween("2026-11-20", new Date("2026-11-21T02:00:00Z"))).toBe(0); // 23h do dia 20 em Brasília
    expect(daysBetween("2026-11-20", "2026-11-25")).toBe(5);
  });
});
