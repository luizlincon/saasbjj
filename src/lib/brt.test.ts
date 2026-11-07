import { describe, expect, it } from "vitest";
import { brtParts } from "./brt";

// 2026-11-02 e segunda-feira. Brasilia e UTC-3 o ano todo (sem horario de verao desde 2019).
describe("brtParts", () => {
  it("domingo_22h_brt_e_domingo_com_segunda_anterior", () => {
    // 01:00Z de segunda ainda e domingo 22:00 em Brasilia
    const p = brtParts(new Date("2026-11-09T01:00:00Z"));
    expect(p).toMatchObject({ todayISO: "2026-11-08", weekday: 0, mondayISO: "2026-11-02" });
  });

  it("segunda_00h30_brt_abre_semana_nova", () => {
    const p = brtParts(new Date("2026-11-09T03:30:00Z"));
    expect(p).toMatchObject({ todayISO: "2026-11-09", weekday: 1, mondayISO: "2026-11-09" });
  });

  it("meia_noite_utc_ainda_e_dia_anterior_em_brt", () => {
    const p = brtParts(new Date("2026-11-09T02:59:59Z"));
    expect(p.todayISO).toBe("2026-11-08");
    expect(p.minutes).toBe(23 * 60 + 59);
  });

  it("minutes_reflete_hora_de_brasilia", () => {
    expect(brtParts(new Date("2026-11-04T15:45:00Z")).minutes).toBe(12 * 60 + 45);
  });

  it("meio_da_semana_aponta_para_a_segunda_certa", () => {
    // quarta 2026-11-04
    const p = brtParts(new Date("2026-11-04T15:00:00Z"));
    expect(p).toMatchObject({ weekday: 3, mondayISO: "2026-11-02" });
  });

  it("virada_de_mes_na_segunda_anterior", () => {
    // sexta 2026-10-02 -> segunda 2026-09-28
    const p = brtParts(new Date("2026-10-02T15:00:00Z"));
    expect(p.mondayISO).toBe("2026-09-28");
  });
});
