import { describe, expect, it } from "vitest";
import { cnpjValido, montarSubconta, montarWebhook, percentualDaComissao, splitDaPlataforma, validarSubconta, type EntradaDaSubconta } from "./subconta-asaas";

const base: EntradaDaSubconta = {
  nome: "Academia Tatame Ltda",
  email: "Dono@Tatame.com.br",
  cpfCnpj: "11.222.333/0001-81",
  telefone: "(11) 91234-5678",
  cep: "01310-100",
  endereco: "Av. Paulista",
  numero: "1000",
  bairro: "Bela Vista",
  faturamentoMensal: 15000,
  tipoEmpresa: "LIMITED",
};

describe("validarSubconta", () => {
  it("CNPJ completo e válido passa", () => {
    expect(cnpjValido("11.222.333/0001-81")).toBe(true);
    expect(validarSubconta(base)).toEqual({});
  });
  it("CNPJ com dígito errado, sem tipo de empresa e campos vazios são recusados", () => {
    const e = validarSubconta({ ...base, cpfCnpj: "11.222.333/0001-80", tipoEmpresa: undefined, cep: "123", telefone: "1", faturamentoMensal: 0 });
    expect(Object.keys(e).sort()).toEqual(["cep", "cpfCnpj", "faturamentoMensal", "telefone", "tipoEmpresa"]);
  });
  it("CPF exige nascimento e dígitos válidos", () => {
    const pf = { ...base, cpfCnpj: "529.982.247-25", tipoEmpresa: undefined };
    expect(validarSubconta(pf)).toEqual({ nascimento: "Informe a data de nascimento." });
    expect(validarSubconta({ ...pf, nascimento: "1990-05-10" })).toEqual({});
    expect(validarSubconta({ ...pf, cpfCnpj: "111.111.111-11", nascimento: "1990-05-10" }).cpfCnpj).toBeTruthy();
  });
  it("documento com tamanho estranho é recusado", () => {
    expect(validarSubconta({ ...base, cpfCnpj: "123" }).cpfCnpj).toContain("CPF");
  });
});

describe("montarSubconta", () => {
  it("PJ: só dígitos, e-mail minúsculo, companyType e sem birthDate", () => {
    const p = montarSubconta(base);
    expect(p).toMatchObject({ cpfCnpj: "11222333000181", email: "dono@tatame.com.br", mobilePhone: "11912345678", postalCode: "01310100", companyType: "LIMITED", incomeValue: 15000 });
    expect(p).not.toHaveProperty("birthDate");
  });
  it("PF: birthDate e sem companyType", () => {
    const p = montarSubconta({ ...base, cpfCnpj: "529.982.247-25", nascimento: "1990-05-10", tipoEmpresa: undefined });
    expect(p).toMatchObject({ birthDate: "1990-05-10" });
    expect(p).not.toHaveProperty("companyType");
  });
});

describe("webhook e comissão", () => {
  it("webhook leva token, url e os eventos tratados", () => {
    const w = montarWebhook({ url: "https://x/api/public/asaas-webhook", authToken: "tok", email: "a@b.com" });
    expect(w).toMatchObject({ url: "https://x/api/public/asaas-webhook", authToken: "tok", enabled: true });
    expect(w["events"]).toContain("PAYMENT_RECEIVED");
  });
  it("percentual: vazio, zero, texto e acima de 30 viram sem comissão; vírgula vale", () => {
    for (const v of [undefined, "", "0", "abc", "31", "-2"]) expect(percentualDaComissao(v)).toBeNull();
    expect(percentualDaComissao("2,5")).toBe(2.5);
    expect(percentualDaComissao("30")).toBe(30);
  });
  it("split só existe com percentual E carteira válida", () => {
    expect(splitDaPlataforma(2.5, "abc12345-def")).toEqual([{ walletId: "abc12345-def", percentualValue: 2.5 }]);
    expect(splitDaPlataforma(null, "abc12345-def")).toBeUndefined();
    expect(splitDaPlataforma(2.5, undefined)).toBeUndefined();
    expect(splitDaPlataforma(2.5, "x y")).toBeUndefined();
  });
});
