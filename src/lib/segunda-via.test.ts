import { describe, expect, it } from "vitest";
import { celularCompleto, LimitadorDeTentativas, mascaraCelular, mesmoTelefone, nomeAbreviado, padraoDeBusca } from "./segunda-via";

describe("padraoDeBusca", () => {
  it("coloca_curinga_entre_os_digitos", () => expect(padraoDeBusca("11987654321")).toBe("%1%1%9%8%7%6%5%4%3%2%1%"));
});

describe("mesmoTelefone", () => {
  it("ignora_mascara_e_codigo_do_pais", () => {
    expect(mesmoTelefone("(11) 98765-4321", "5511987654321")).toBe(true);
    expect(mesmoTelefone("11987654321", "+55 11 98765-4321")).toBe(true);
  });
  it("numeros_diferentes_ou_invalidos_nao_casam", () => {
    expect(mesmoTelefone("11987654321", "11987654322")).toBe(false);
    expect(mesmoTelefone("123", "123")).toBe(false);
    expect(mesmoTelefone(null, "11987654321")).toBe(false);
  });
});

describe("nomeAbreviado", () => {
  it("primeiro_nome_e_inicial_do_ultimo", () => {
    expect(nomeAbreviado("Heitor Souza Lima")).toBe("Heitor L.");
    expect(nomeAbreviado("  maria   silva ")).toBe("maria S.");
  });
  it("nome_unico_fica_como_esta", () => expect(nomeAbreviado("Heitor")).toBe("Heitor"));
});

describe("LimitadorDeTentativas", () => {
  it("bloqueia_depois_do_maximo_e_libera_depois_da_janela", () => {
    const l = new LimitadorDeTentativas(3, 1000);
    expect([l.tentar("ip", 0), l.tentar("ip", 1), l.tentar("ip", 2)]).toEqual([true, true, true]);
    expect(l.tentar("ip", 3)).toBe(false);
    expect(l.tentar("outro", 3)).toBe(true);
    expect(l.tentar("ip", 1500)).toBe(true);
  });
});

describe("mascaraCelular", () => {
  it.each([
    ["", ""],
    ["1", "(1"],
    ["119", "(11) 9"],
    ["1198765", "(11) 9876-5"],
    ["11987654321", "(11) 98765-4321"],
    ["119876543219999", "(11) 98765-4321"],
    ["+55 (11) 98765-4321", "(11) 98765-4321"],
    ["abc11x98765-4321", "(11) 98765-4321"],
  ])("%s -> %s", (entrada, esperado) => expect(mascaraCelular(entrada)).toBe(esperado));
});

describe("celularCompleto", () => {
  it("so_aceita_ddd_mais_9_digitos_validos", () => {
    expect(celularCompleto("(11) 98765-4321")).toBe(true);
    expect(celularCompleto("(11) 8765-4321")).toBe(false);
    expect(celularCompleto("(11) 98765-432")).toBe(false);
    expect(celularCompleto("(00) 98765-4321")).toBe(false);
    expect(celularCompleto("(11) 11111-1111")).toBe(false);
  });
});
