import { describe, expect, it } from "vitest";
import { validarCadastro } from "./editar-cadastro";

const HOJE = "2026-12-16";

describe("validarCadastro", () => {
  it("normaliza nome e telefone", () => {
    const r = validarCadastro({ nome: "  Anderson   Oliveira  Barbosa ", telefone: "(61) 99380-2889", nascimento: "1987-05-10" }, HOJE);
    expect(r).toEqual({ ok: true, dados: { nome: "Anderson Oliveira Barbosa", telefone: "61993802889", nascimento: "1987-05-10" } });
  });
  it("telefone vazio vira null", () => {
    const r = validarCadastro({ nome: "Ana Lima", telefone: "", nascimento: "2000-01-01" }, HOJE);
    expect(r.ok && r.dados.telefone).toBeNull();
  });
  it("recusa nome curto e telefone com tamanho errado", () => {
    expect(validarCadastro({ nome: "Al", telefone: "", nascimento: "2000-01-01" }, HOJE).ok).toBe(false);
    expect(validarCadastro({ nome: "Ana Lima", telefone: "9938", nascimento: "2000-01-01" }, HOJE).ok).toBe(false);
  });
  it("recusa data impossível, futura ou vazia", () => {
    expect(validarCadastro({ nome: "Ana Lima", telefone: "", nascimento: "2000-02-31" }, HOJE).ok).toBe(false);
    expect(validarCadastro({ nome: "Ana Lima", telefone: "", nascimento: "2027-01-01" }, HOJE).ok).toBe(false);
    expect(validarCadastro({ nome: "Ana Lima", telefone: "", nascimento: "" }, HOJE).ok).toBe(false);
  });
});
