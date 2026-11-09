import { describe, expect, it } from "vitest";
import { bandeiraDe, luhnValido, mascaraNumero, mascaraValidade, validarCartao, type DadosCartao } from "./cartao";

const HOJE = new Date("2026-11-08T12:00:00Z");
const ok: DadosCartao = { nome: "Luiz Lincon", numero: "4111 1111 1111 1111", validade: "12/30", ccv: "123", cep: "01310-100", numeroEndereco: "100" };

describe("luhn e bandeira", () => {
  it("números de teste conhecidos", () => {
    for (const n of ["4111111111111111", "5555555555554444", "378282246310005", "4012001037141112"]) expect(luhnValido(n)).toBe(true);
    for (const n of ["4111111111111112", "123", "", "abcd"]) expect(luhnValido(n)).toBe(false);
  });
  it("bandeiras", () => {
    expect(bandeiraDe("4111 1111 1111 1111")).toBe("visa");
    expect(bandeiraDe("5555555555554444")).toBe("mastercard");
    expect(bandeiraDe("378282246310005")).toBe("amex");
    expect(bandeiraDe("6362970000457013")).toBe("elo");
    expect(bandeiraDe("1234")).toBe("desconhecida");
  });
  it("máscaras", () => {
    expect(mascaraNumero("4111111111111111")).toBe("4111 1111 1111 1111");
    expect(mascaraNumero("378282246310005")).toBe("3782 822463 10005");
    expect(mascaraValidade("1230")).toBe("12/30");
    expect(mascaraValidade("1")).toBe("1");
  });
});

describe("validarCartao", () => {
  it("cartão correto vira os campos do Asaas, só com dígitos", () => {
    const r = validarCartao(ok, HOJE);
    expect(r).toEqual({ ok: true, cartao: { holderName: "Luiz Lincon", number: "4111111111111111", expiryMonth: "12", expiryYear: "2030", ccv: "123", postalCode: "01310100", addressNumber: "100" } });
  });
  it.each([
    [{ nome: "Luiz" }, /nome/],
    [{ numero: "4111 1111 1111 1112" }, /número do cartão/],
    [{ validade: "13/30" }, /Validade/],
    [{ validade: "10/26" }, /vencido/],
    [{ ccv: "12" }, /3 dígitos/],
    [{ cep: "123" }, /CEP/],
    [{ numeroEndereco: " " }, /número do endereço/],
  ])("recusa %j", (troca, msg) => {
    const r = validarCartao({ ...ok, ...(troca as object) }, HOJE);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.erro).toMatch(msg);
  });
  it("amex pede 4 dígitos de segurança", () => {
    expect(validarCartao({ ...ok, numero: "378282246310005", ccv: "123" }, HOJE).ok).toBe(false);
    expect(validarCartao({ ...ok, numero: "378282246310005", ccv: "1234" }, HOJE).ok).toBe(true);
  });
  it("cartão que vence neste mês ainda vale até o último dia", () => {
    expect(validarCartao({ ...ok, validade: "11/26" }, HOJE).ok).toBe(true);
  });
});
