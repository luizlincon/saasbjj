import { describe, expect, it } from "vitest";
import { aplicarCupom, descricaoCupom, motivoCupomInvalido, normalizarCodigo, type CupomRegra } from "./cupom";

const base: CupomRegra = { tipo: "percentual", valor: 10, ativo: true, validade_ate: null, limite_usos: null, usos: 0 };

describe("normalizarCodigo", () => {
  it("maiúsculas, sem espaços", () => {
    expect(normalizarCodigo(" promo 10 ")).toBe("PROMO10");
    expect(normalizarCodigo("a-b_c")).toBe("A-B_C");
  });
  it.each(["", "ab", "a".repeat(31), "promo!", "promo%", null, undefined])("recusa %j", (v) => expect(normalizarCodigo(v as never)).toBeNull());
});

describe("motivoCupomInvalido", () => {
  it("vale", () => expect(motivoCupomInvalido(base, "2026-11-10")).toBeNull());
  it("inativo, vencido e esgotado", () => {
    expect(motivoCupomInvalido({ ...base, ativo: false }, "2026-11-10")).toMatch(/ativo/);
    expect(motivoCupomInvalido({ ...base, validade_ate: "2026-11-09" }, "2026-11-10")).toMatch(/venceu/);
    expect(motivoCupomInvalido({ ...base, limite_usos: 5, usos: 5 }, "2026-11-10")).toMatch(/esgotou/);
  });
  it("vence só depois do último dia", () => {
    expect(motivoCupomInvalido({ ...base, validade_ate: "2026-11-10" }, "2026-11-10")).toBeNull();
    expect(motivoCupomInvalido({ ...base, limite_usos: 5, usos: 4 }, "2026-11-10")).toBeNull();
  });
});

describe("aplicarCupom: só a 1ª mensalidade, nunca a taxa", () => {
  it("percentual", () => expect(aplicarCupom({ tipo: "percentual", valor: 10 }, 130, 0)).toEqual({ desconto: 13, total: 117 }));
  it("valor fixo", () => expect(aplicarCupom({ tipo: "valor", valor: 30 }, 130, 0)).toEqual({ desconto: 30, total: 100 }));
  it("a taxa de matrícula não recebe desconto", () => {
    expect(aplicarCupom({ tipo: "percentual", valor: 50 }, 100, 40)).toEqual({ desconto: 50, total: 90 });
  });
  it("desconto maior que a mensalidade fica limitado, e a 1ª cobrança nunca passa de R$ 5 para baixo", () => {
    expect(aplicarCupom({ tipo: "valor", valor: 500 }, 130, 0)).toEqual({ desconto: 125, total: 5 });
    expect(aplicarCupom({ tipo: "percentual", valor: 100 }, 130, 0)).toEqual({ desconto: 125, total: 5 });
    expect(aplicarCupom({ tipo: "percentual", valor: 100 }, 130, 40)).toEqual({ desconto: 130, total: 40 });
  });
  it("arredonda em centavos", () => expect(aplicarCupom({ tipo: "percentual", valor: 33.33 }, 129.9, 0)).toEqual({ desconto: 43.3, total: 86.6 }));
  it("mensalidade menor que o mínimo: sem desconto negativo", () => expect(aplicarCupom({ tipo: "valor", valor: 10 }, 4, 0)).toEqual({ desconto: 0, total: 4 }));
});

describe("descricaoCupom", () => {
  it("texto para o cliente", () => {
    expect(descricaoCupom({ tipo: "percentual", valor: 10 })).toBe("10% de desconto na 1ª mensalidade");
    expect(descricaoCupom({ tipo: "valor", valor: 20 })).toMatch(/R\$\s?20,00 de desconto na 1ª mensalidade/);
  });
});
