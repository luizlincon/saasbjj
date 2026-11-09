import { describe, expect, it } from "vitest";
import { formatarMotivo, motivoDoAsaas, MOTIVO_PADRAO } from "./motivo-recusa";

describe("motivoDoAsaas", () => {
  it("lê código e descrição do erro do Asaas", () => {
    const e = new Error('Asaas API error: 400 {"errors":[{"code":"invalid_creditCard","description":"Transação não autorizada: saldo insuficiente."}]}');
    expect(motivoDoAsaas(e)).toEqual({ codigo: "invalid_creditCard", texto: "Transação não autorizada: saldo insuficiente." });
    expect(formatarMotivo(motivoDoAsaas(e))).toBe("Transação não autorizada: saldo insuficiente. (invalid_creditCard)");
  });
  it("nunca repassa número de cartão que o Asaas ecoar", () => {
    const e = new Error('Asaas API error: 400 {"errors":[{"description":"Cartão 4111111111111111 inválido"}]}');
    expect(motivoDoAsaas(e).texto).toBe("Cartão … inválido");
  });
  it("sem corpo legível: texto padrão", () => {
    expect(motivoDoAsaas(new Error("Asaas API error: 400")).texto).toBe(MOTIVO_PADRAO);
    expect(motivoDoAsaas(new Error("Asaas API error: 400 {quebrado")).texto).toBe(MOTIVO_PADRAO);
    expect(motivoDoAsaas(null).texto).toBe(MOTIVO_PADRAO);
  });
  it("limita o tamanho e o código a caracteres seguros", () => {
    const e = new Error(`Asaas API error: 400 ${JSON.stringify({ errors: [{ code: "a<b>c", description: "x".repeat(500) }] })}`);
    const m = motivoDoAsaas(e);
    expect(m.texto.length).toBe(140);
    expect(m.codigo).toBe("abc");
  });
});
