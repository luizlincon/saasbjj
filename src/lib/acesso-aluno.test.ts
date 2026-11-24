import { describe, expect, it } from "vitest";
import { cpfSoDigitos, emailNormalizado, emailsDivergem, erroDaSenha, gerarSenhaTemporaria, pessoasDeAcesso, type ResponsavelVinculado } from "./acesso-aluno";

describe("emailNormalizado", () => {
  it("normaliza e rejeita o que não é e-mail", () => {
    expect(emailNormalizado("  Maria@Gmail.COM ")).toBe("maria@gmail.com");
    expect(emailNormalizado("maria@gmail")).toBeNull();
    expect(emailNormalizado("")).toBeNull();
    expect(emailNormalizado(null)).toBeNull();
  });
});

describe("erroDaSenha", () => {
  it("exige 8+ caracteres, sem espaço, até 72", () => {
    expect(erroDaSenha("curta")).toMatch(/pelo menos 8/);
    expect(erroDaSenha("com espaco 1")).toMatch(/espaços/);
    expect(erroDaSenha("a".repeat(73))).toMatch(/no máximo 72/);
    expect(erroDaSenha("Boa1senha")).toBeNull();
  });
});

describe("gerarSenhaTemporaria", () => {
  const fixo = (seq: number[]) => {
    let i = 0;
    return (n: number) => seq[i++ % seq.length]! % n;
  };
  it("tem o tamanho pedido, com maiúscula, minúscula e número, sem caracteres ambíguos", () => {
    for (const seq of [[0], [1, 7, 3], [5, 2, 9, 4, 11], [23, 22, 21]]) {
      const s = gerarSenhaTemporaria(fixo(seq));
      expect(s).toHaveLength(10);
      expect(s).toMatch(/[A-Z]/);
      expect(s).toMatch(/[a-z]/);
      expect(s).toMatch(/[0-9]/);
      expect(s).not.toMatch(/[O0lI1]/);
    }
  });
  it("com sorteio de verdade não repete", () => {
    const aleatorio = (n: number) => Math.floor(Math.random() * n);
    expect(new Set(Array.from({ length: 50 }, () => gerarSenhaTemporaria(aleatorio))).size).toBe(50);
  });
});

describe("pessoasDeAcesso", () => {
  const aluno = { id: "a", nome: "Aluno", email: "a@x.com", cpf: null, userId: null, menor: false };
  const mae: ResponsavelVinculado = { id: "g1", nome: "Mãe", email: "mae@x.com", cpf: "11144477735", userId: "u1", parentesco: "mae", pagador: true };
  const pai: ResponsavelVinculado = { id: "g2", nome: "Ana Pai", email: null, cpf: null, userId: null, parentesco: "pai", pagador: false };
  it("maior de idade: só ele", () => {
    expect(pessoasDeAcesso(aluno, [mae]).map((p) => p.id)).toEqual(["a"]);
  });
  it("menor: os responsáveis, pagador primeiro; o aluno só se já tem conta", () => {
    const menor = { ...aluno, menor: true };
    expect(pessoasDeAcesso(menor, [pai, mae]).map((p) => p.id)).toEqual(["g1", "g2"]);
    expect(pessoasDeAcesso({ ...menor, userId: "ua" }, [pai, mae]).map((p) => p.id)).toEqual(["a", "g1", "g2"]);
  });
  it("menor sem responsável cadastrado não inventa ninguém", () => {
    expect(pessoasDeAcesso({ ...aluno, menor: true }, [])).toEqual([]);
  });
});

describe("emailsDivergem / cpfSoDigitos", () => {
  it("só diverge quando os dois existem e são diferentes", () => {
    expect(emailsDivergem("A@x.com", "a@x.com")).toBe(false);
    expect(emailsDivergem("a@x.com", "b@x.com")).toBe(true);
    expect(emailsDivergem(null, "b@x.com")).toBe(false);
  });
  it("CPF precisa de 11 dígitos", () => {
    expect(cpfSoDigitos("111.444.777-35")).toBe("11144477735");
    expect(cpfSoDigitos("123")).toBeNull();
    expect(cpfSoDigitos(null)).toBeNull();
  });
});
