import { describe, expect, it } from "vitest";
import { calcularDesconto, descricaoDoDesconto, mensalNaRenovacao, valorCheio } from "./desconto-matricula";

describe("calcularDesconto", () => {
  it("valor em reais sobre o cheio", () => {
    expect(calcularDesconto({ mensalAtual: 200, descontoAtual: 0, modo: "valor", quantia: 50 })).toEqual({ ok: true, cheio: 200, desconto: 50, novoMensal: 150 });
  });
  it("percentual é sobre o valor cheio, com arredondamento em centavos", () => {
    expect(calcularDesconto({ mensalAtual: 199.9, descontoAtual: 0, modo: "percentual", quantia: 15 })).toEqual({ ok: true, cheio: 199.9, desconto: 29.99, novoMensal: 169.91 });
  });
  it("trocar o desconto substitui o anterior (não acumula)", () => {
    // cheio 200, já com R$ 50 de desconto (cobra 150): 10% passa a ser R$ 20 (cobra 180), não 10% de 150
    expect(calcularDesconto({ mensalAtual: 150, descontoAtual: 50, modo: "percentual", quantia: 10 })).toEqual({ ok: true, cheio: 200, desconto: 20, novoMensal: 180 });
  });
  it("desconto 0 remove e volta ao cheio", () => {
    expect(calcularDesconto({ mensalAtual: 150, descontoAtual: 50, modo: "valor", quantia: 0 })).toEqual({ ok: true, cheio: 200, desconto: 0, novoMensal: 200 });
  });
  it("recusa negativo, percentual acima de 100, não numérico e piso de R$ 5", () => {
    expect(calcularDesconto({ mensalAtual: 200, descontoAtual: 0, modo: "valor", quantia: -1 }).ok).toBe(false);
    expect(calcularDesconto({ mensalAtual: 200, descontoAtual: 0, modo: "percentual", quantia: 101 }).ok).toBe(false);
    expect(calcularDesconto({ mensalAtual: 200, descontoAtual: 0, modo: "valor", quantia: Number.NaN }).ok).toBe(false);
    expect(calcularDesconto({ mensalAtual: 200, descontoAtual: 0, modo: "valor", quantia: 196 }).ok).toBe(false);
    expect(calcularDesconto({ mensalAtual: 200, descontoAtual: 0, modo: "valor", quantia: 195 })).toMatchObject({ ok: true, novoMensal: 5 });
    expect(calcularDesconto({ mensalAtual: 200, descontoAtual: 0, modo: "percentual", quantia: 100 }).ok).toBe(false);
  });
  it("cortesia (valor zero) não tem o que descontar", () => {
    expect(calcularDesconto({ mensalAtual: 0, descontoAtual: 0, modo: "valor", quantia: 10 }).ok).toBe(false);
  });
});

describe("renovação e textos", () => {
  it("renovação mantém o desconto guardado, respeitando o piso e o preço do plano", () => {
    expect(mensalNaRenovacao(200, 0)).toBe(200);
    expect(mensalNaRenovacao(200, 50)).toBe(150);
    expect(mensalNaRenovacao(200, 500)).toBe(5);
  });
  it("valor cheio e descrição", () => {
    expect(valorCheio(150, 50)).toBe(200);
    expect(descricaoDoDesconto(0, 200)).toBe("Sem desconto");
    expect(descricaoDoDesconto(50, 200)).toBe("R$ 50,00 por mês (25%)");
  });
});
