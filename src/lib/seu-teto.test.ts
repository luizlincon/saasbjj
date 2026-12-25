import { describe, expect, it } from "vitest";
import { calcularTeto, conselhoDoTeto } from "./seu-teto";

describe("calcularTeto", () => {
  it("tatame de 100 m² comporta 21 por aula e teto perto de 100 alunos", () => {
    const r = calcularTeto(100, 60, 150);
    expect(r.porAula).toBe(21);
    expect(r.teto).toBe(99);
    expect(r.faturaHoje).toBe(9000);
    expect(r.faturaLotado).toBe(14850);
    expect(r.faltam).toBe(39);
    expect(r.usoPct).toBe(61);
    expect(r.situacao).toBe("folgado");
  });

  it("100 alunos em 30 m² é apertado e sugere metragem ideal maior", () => {
    const r = calcularTeto(30, 100, 150);
    expect(r.situacao).toBe("apertado");
    expect(r.metragemIdeal).toBeGreaterThan(90);
    expect(conselhoDoTeto(30, 100, 150)).toContain("muito apertado");
    expect(conselhoDoTeto(30, 100, 150)).toContain(`${r.metragemIdeal} m²`);
  });

  it("perto do teto manda subir ticket, não encher", () => {
    const r = calcularTeto(100, 95, 150);
    expect(r.situacao).toBe("limite");
    expect(conselhoDoTeto(100, 95, 150)).toContain("subir a mensalidade");
  });

  it("folgado aponta captação e retenção", () => {
    expect(conselhoDoTeto(100, 40, 150)).toContain("captação e retenção");
  });

  it("zero alunos e entradas inválidas não quebram", () => {
    expect(calcularTeto(100, 0, 150).situacao).toBe("vazio");
    const r = calcularTeto(-10, -5, -1);
    expect(r.porAula).toBe(1);
    expect(r.faturaHoje).toBe(0);
    expect(r.usoPct).toBe(0);
  });
});
