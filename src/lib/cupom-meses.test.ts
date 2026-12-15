import { describe, expect, it } from "vitest";
import { planejarMesesPagos } from "./cupom-meses";

describe("planejarMesesPagos", () => {
  it("6 meses de cortesia e o 7º cobrado pelo Asaas", () => {
    const p = planejarMesesPagos("2026-12-15", 15, 6);
    expect(p.vencimentos).toEqual(["2026-12-15", "2027-01-15", "2027-02-15", "2027-03-15", "2027-04-15", "2027-05-15"]);
    expect(p.primeiraCobrancaAsaas).toBe("2027-06-15");
  });

  it("dia 31 cai no último dia dos meses curtos e volta ao 31 depois", () => {
    const p = planejarMesesPagos("2026-12-31", 31, 3);
    expect(p.vencimentos).toEqual(["2026-12-31", "2027-01-31", "2027-02-28"]);
    expect(p.primeiraCobrancaAsaas).toBe("2027-03-31");
  });

  it("recusa número de meses fora de 1 a 12", () => {
    expect(() => planejarMesesPagos("2026-12-10", 10, 0)).toThrow();
    expect(() => planejarMesesPagos("2026-12-10", 10, 13)).toThrow();
    expect(() => planejarMesesPagos("2026-12-10", 10, 1.5)).toThrow();
  });
});
