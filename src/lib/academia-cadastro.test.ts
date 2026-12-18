import { describe, expect, it } from "vitest";
import { sugerirSlug, temErros, validarCadastro, type EntradaDoCadastro } from "./academia-cadastro";

const ok: EntradaDoCadastro = { nomeAcademia: "Gracie Centro", slug: "gracie-centro", nomeDono: "João da Silva", email: "joao@x.com", senha: "umaSenhaBoa1" };

describe("validarCadastro", () => {
  it("aceita um cadastro completo", () => expect(temErros(validarCadastro(ok))).toBe(false));
  it("recusa slug reservado, inválido e senha curta ou óbvia", () => {
    expect(validarCadastro({ ...ok, slug: "api" }).slug).toMatch(/reservado/);
    expect(validarCadastro({ ...ok, slug: "Com Espaço" }).slug).toBeTruthy();
    expect(validarCadastro({ ...ok, senha: "1234567" }).senha).toBeTruthy();
    expect(validarCadastro({ ...ok, senha: "aaaaaaaaaa" }).senha).toMatch(/óbvia/);
  });
  it("recusa e-mail, nome e telefone inválidos", () => {
    const e = validarCadastro({ ...ok, email: "sem-arroba", nomeDono: "Jo", nomeAcademia: "A", telefone: "abc" });
    expect(Object.keys(e).sort()).toEqual(["email", "nomeAcademia", "nomeDono", "telefone"]);
  });
  it("sugere o slug a partir do nome", () => expect(sugerirSlug("Jiu-Jítsu São José")).toBe("jiu-jitsu-sao-jose"));
});
