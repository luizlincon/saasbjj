import { describe, expect, it } from "vitest";
import { dataHoraLocalParaIso, isoParaDataHoraLocal } from "./datas";

describe("dataHoraLocalParaIso", () => {
  it("interpreta o valor do campo como horário de Brasília (UTC-3)", () => {
    expect(dataHoraLocalParaIso("2026-11-10T10:00")).toBe("2026-11-10T13:00:00.000Z");
  });
  it("vira o dia quando passa da meia-noite UTC", () => {
    expect(dataHoraLocalParaIso("2026-11-10T22:30")).toBe("2026-11-11T01:30:00.000Z");
  });
  it("aceita segundos", () => {
    expect(dataHoraLocalParaIso("2026-11-10T10:00:30")).toBe("2026-11-10T13:00:30.000Z");
  });
  it("vazio ou inválido devolve null", () => {
    expect(dataHoraLocalParaIso("")).toBeNull();
    expect(dataHoraLocalParaIso("amanhã")).toBeNull();
    expect(dataHoraLocalParaIso("2026-13-40T10:00")).toBeNull();
  });
});

describe("isoParaDataHoraLocal", () => {
  it("devolve o horário de Brasília no formato do campo", () => {
    expect(isoParaDataHoraLocal("2026-11-10T13:00:00.000Z")).toBe("2026-11-10T10:00");
  });
  it("vai e volta sem perder o instante", () => {
    const iso = "2026-12-31T02:45:00.000Z";
    expect(dataHoraLocalParaIso(isoParaDataHoraLocal(iso))).toBe(iso);
  });
});
