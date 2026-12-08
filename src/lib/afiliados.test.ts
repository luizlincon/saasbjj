import { describe, expect, it } from "vitest";
import { baseDaComissao, calcularComissao, ehAutoindicacao, gerarCodigo, linkDoAfiliado, normalizarCodigo, problemaDaChavePix, resumirIndicacoes } from "./afiliados";
import { guardarRef, lerRef } from "./afiliado-ref";

describe("código e link", () => {
  it("gera 6 caracteres sem letras ambíguas e normaliza o que o usuário digita", () => {
    for (let i = 0; i < 200; i++) expect(gerarCodigo()).toMatch(/^[A-HJKMNP-Z2-9]{6}$/);
    expect(normalizarCodigo("  ab3x9k ")).toBe("AB3X9K");
    expect(normalizarCodigo("ab")).toBeNull();
    expect(normalizarCodigo("a b c d")).toBeNull();
    expect(normalizarCodigo(null)).toBeNull();
  });
  it("monta o link da matrícula", () => {
    expect(linkDoAfiliado("https://www.progressivebjj.com.br/", "AB3X9K")).toBe("https://www.progressivebjj.com.br/matricula?ref=AB3X9K");
  });
});

describe("calcularComissao", () => {
  it("10% arredondado ao centavo", () => {
    expect(calcularComissao(150, 10)).toBe(15);
    expect(calcularComissao(99.9, 10)).toBe(9.99);
    expect(calcularComissao(119.9, 10)).toBe(11.99);
    expect(calcularComissao(0, 10)).toBe(0);
    expect(calcularComissao(-5, 10)).toBe(0);
    expect(calcularComissao(100, 0)).toBe(0);
  });
});

describe("baseDaComissao", () => {
  const c = { valor: 230, descricao: "Matrícula + Primeira Mensalidade (Plano)", ehProduto: false, ehPrimeiraCobranca: true, taxaDeMatricula: 80 };
  it("1ª cobrança desconta a taxa de matrícula", () => expect(baseDaComissao(c)).toBe(150));
  it("cobrança só da taxa não gera comissão (espera a mensalidade)", () => {
    expect(baseDaComissao({ ...c, valor: 80, descricao: "Taxa de matrícula Progressive BJJ - Plano" })).toBeNull();
  });
  it("mensalidade seguinte (depois de só a taxa) vale inteira", () => {
    expect(baseDaComissao({ ...c, valor: 150, descricao: "Mensalidade 2/12", ehPrimeiraCobranca: false })).toBe(150);
  });
  it("produto nunca gera comissão", () => expect(baseDaComissao({ ...c, ehProduto: true })).toBeNull());
  it("valor que não passa da taxa não gera comissão", () => expect(baseDaComissao({ ...c, valor: 80 })).toBeNull());
});

describe("ehAutoindicacao", () => {
  const afiliado = { cpf: "529.982.247-25", telefone: "(61) 98888-7777" };
  it("mesmo CPF do aluno ou do responsável", () => {
    expect(ehAutoindicacao(afiliado, { cpfs: ["52998224725"], telefones: [] })).toBe(true);
    expect(ehAutoindicacao(afiliado, { cpfs: ["111", "529.982.247-25"], telefones: [] })).toBe(true);
  });
  it("mesmo telefone (com ou sem DDI)", () => {
    expect(ehAutoindicacao(afiliado, { cpfs: [], telefones: ["+55 61 98888-7777"] })).toBe(true);
    expect(ehAutoindicacao(afiliado, { cpfs: [], telefones: ["61988887777"] })).toBe(true);
  });
  it("outra pessoa passa", () => {
    expect(ehAutoindicacao(afiliado, { cpfs: ["39053344705"], telefones: ["61977776666"] })).toBe(false);
    expect(ehAutoindicacao({ cpf: "52998224725" }, { cpfs: [null, undefined], telefones: [null] })).toBe(false);
  });
});

describe("problemaDaChavePix", () => {
  it("confere a forma de cada tipo", () => {
    expect(problemaDaChavePix("EMAIL", "a@b.com")).toBeNull();
    expect(problemaDaChavePix("EMAIL", "ab.com")).not.toBeNull();
    expect(problemaDaChavePix("CPF", "529.982.247-25")).toBeNull();
    expect(problemaDaChavePix("CPF", "123")).not.toBeNull();
    expect(problemaDaChavePix("PHONE", "(61) 98888-7777")).toBeNull();
    expect(problemaDaChavePix("EVP", "123e4567-e89b-12d3-a456-426614174000")).toBeNull();
    expect(problemaDaChavePix("EVP", "xyz")).not.toBeNull();
  });
});

describe("resumirIndicacoes", () => {
  it("soma em centavos e ignora canceladas", () => {
    const r = resumirIndicacoes([
      { status: "liberada", valor_comissao: 0.1 },
      { status: "liberada", valor_comissao: 0.2 },
      { status: "paga", valor_comissao: 15 },
      { status: "aguardando", valor_comissao: null },
      { status: "cancelada", valor_comissao: 99 },
      { status: "revisar", valor_comissao: 15 },
    ]);
    expect(r).toEqual({ indicados: 5, aguardando: 1, aPagar: 0.3, pago: 15, revisar: 1 });
  });
});

describe("afiliado-ref (memória do aparelho)", () => {
  const memoria = () => {
    const m = new Map<string, string>();
    return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k) };
  };
  it("guarda por 30 dias e depois esquece", () => {
    const loja = memoria();
    guardarRef("ab3x9k", 1_000, loja);
    expect(lerRef(2_000, loja)).toBe("AB3X9K");
    expect(lerRef(1_000 + 30 * 24 * 3_600_000 + 1, loja)).toBeNull();
    expect(lerRef(2_000, loja)).toBeNull(); // vencido foi apagado
  });
  it("o link mais novo vence e código inválido não grava", () => {
    const loja = memoria();
    guardarRef("AAAA11", 0, loja);
    guardarRef("BBBB22", 0, loja);
    guardarRef("x", 0, loja);
    expect(lerRef(1, loja)).toBe("BBBB22");
  });
  it("armazenamento corrompido ou ausente nunca quebra", () => {
    const loja = memoria();
    loja.setItem("progressive:afiliado-ref", "{lixo");
    expect(lerRef(1, loja)).toBeNull();
    expect(lerRef(1, null)).toBeNull();
    expect(() => guardarRef("AAAA11", 0, null)).not.toThrow();
  });
});
