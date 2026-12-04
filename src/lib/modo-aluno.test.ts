import { describe, expect, it } from "vitest";
import { chaveModoAluno, gravarModoAluno, lerModoAluno, papelExibido, podeAlternar } from "./modo-aluno";

const memoria = () => {
  const d = new Map<string, string>();
  return { getItem: (k: string) => d.get(k) ?? null, setItem: (k: string, v: string) => void d.set(k, v), removeItem: (k: string) => void d.delete(k), d };
};

describe("armazenamento do modo aluno", () => {
  it("liga, lê e desliga por usuário (um login não liga a visão de outro)", () => {
    const s = memoria();
    gravarModoAluno(s, "u1", true);
    expect(lerModoAluno(s, "u1")).toBe(true);
    expect(lerModoAluno(s, "u2")).toBe(false);
    gravarModoAluno(s, "u1", false);
    expect(lerModoAluno(s, "u1")).toBe(false);
    expect(s.d.size).toBe(0);
  });
  it("valor estranho guardado não liga", () => {
    const s = memoria();
    s.setItem(chaveModoAluno("u1"), "true");
    expect(lerModoAluno(s, "u1")).toBe(false);
  });
  it("sem storage ou sem usuário, é falso e não quebra", () => {
    expect(lerModoAluno(null, "u1")).toBe(false);
    expect(lerModoAluno(memoria(), null)).toBe(false);
    expect(() => gravarModoAluno(null, "u1", true)).not.toThrow();
    const quebrado = { getItem: () => { throw new Error("bloqueado"); }, setItem: () => { throw new Error("bloqueado"); }, removeItem: () => { throw new Error("bloqueado"); } };
    expect(lerModoAluno(quebrado, "u1")).toBe(false);
    expect(() => gravarModoAluno(quebrado, "u1", true)).not.toThrow();
  });
});

describe("papel exibido", () => {
  it("só alterna quem tem cadastro de aluno e outro papel", () => {
    expect(podeAlternar("admin_master", true)).toBe(true);
    expect(podeAlternar("teacher", true)).toBe(true);
    expect(podeAlternar("admin", false)).toBe(false);
    expect(podeAlternar("student", true)).toBe(false);
  });
  it("modo ligado vira aluno; desligado mantém o papel real", () => {
    expect(papelExibido("admin_master", true, true)).toBe("student");
    expect(papelExibido("admin_master", true, false)).toBe("admin_master");
  });
  it("sem cadastro de aluno, o modo guardado é ignorado (nunca esconde o painel de quem não pode voltar)", () => {
    expect(papelExibido("admin", false, true)).toBe("admin");
  });
  it("quem já é só aluno continua aluno", () => {
    expect(papelExibido("student", true, true)).toBe("student");
    expect(papelExibido("student", false, false)).toBe("student");
  });
});
