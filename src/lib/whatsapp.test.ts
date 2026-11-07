import { describe, expect, it } from "vitest";
import { emailValido, normalizarTelefone, whatsappLink } from "./whatsapp";

describe("normalizarTelefone", () => {
  it.each([
    ["(11) 99999-8888", "5511999998888"],
    ["+55 11 99999-8888", "5511999998888"],
    ["11999998888", "5511999998888"],
    ["5511999998888", "5511999998888"],
    ["1133334444", "551133334444"], // fixo, 10 digitos
    ["(55) 99999-8888", "5555999998888"], // DDD 55 (RS) nao pode ser confundido com o codigo do pais
  ])("%s -> %s", (bruto, esperado) => {
    expect(normalizarTelefone(bruto)).toBe(esperado);
  });

  it.each([
    [""],
    [null],
    [undefined],
    ["abc"],
    ["999-8888"], // sem DDD
    ["(11) 9999"], // incompleto
    ["11111111111"], // tudo igual
    ["0000000000"],
    ["551199999888877"], // longo demais
    ["(01) 99999-8888"], // DDD invalido
  ])("%s -> null", (bruto) => {
    expect(normalizarTelefone(bruto)).toBeNull();
  });
});

describe("whatsappLink", () => {
  it("monta_link_wa_me_com_mensagem_codificada", () => {
    expect(whatsappLink("(11) 99999-8888", "Olá, tudo bem?")).toBe(
      `https://wa.me/5511999998888?text=${encodeURIComponent("Olá, tudo bem?")}`,
    );
  });

  it.each([[null], [""], ["999-8888"]])("telefone_invalido_%s_devolve_null", (tel) => {
    expect(whatsappLink(tel, "x")).toBeNull();
  });
});

describe("emailValido", () => {
  it("apara_e_poe_em_minusculas", () => {
    expect(emailValido("  Ana@Exemplo.COM ")).toBe("ana@exemplo.com");
  });

  it.each([["semarroba"], ["a@b"], ["a b@c.com"], [""], [null], [undefined]])(
    "%s -> null",
    (bruto) => {
      expect(emailValido(bruto)).toBeNull();
    },
  );
});
