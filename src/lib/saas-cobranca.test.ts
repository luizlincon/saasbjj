import { describe, expect, it } from "vitest";
import { academiaDaReferencia, deveSuspender, DIAS_DE_CARENCIA, primeiroVencimento, proximoStatus, referenciaDaAssinatura, valorEmReais } from "./saas-cobranca";

const ID = "aaaaaaaa-0000-0000-0000-000000000001";

describe("referência", () => {
  it("vai e volta; recusa lixo", () => {
    expect(academiaDaReferencia(referenciaDaAssinatura(ID))).toBe(ID);
    for (const ruim of [null, undefined, "loja:" + ID, "saas:abc", "saas:" + ID + "x", 3]) expect(academiaDaReferencia(ruim)).toBeNull();
  });
});

describe("proximoStatus", () => {
  it("pagamento ativa trial, inadimplente, suspensa e cancelada que reassina; não mexe em ativa", () => {
    for (const s of ["trial", "inadimplente", "suspensa", "cancelada"] as const) expect(proximoStatus(s, "PAYMENT_RECEIVED")).toBe("ativa");
    expect(proximoStatus("ativa", "PAYMENT_CONFIRMED")).toBeNull();
  });
  it("estorno/chargeback suspende na hora, sem carência nova", () => {
    for (const s of ["ativa", "inadimplente", "trial"] as const) {
      expect(proximoStatus(s, "PAYMENT_REFUNDED")).toBe("suspensa");
      expect(proximoStatus(s, "PAYMENT_CHARGEBACK_REQUESTED")).toBe("suspensa");
    }
    expect(proximoStatus("suspensa", "PAYMENT_REFUNDED")).toBeNull();
    expect(proximoStatus("cancelada", "PAYMENT_REFUNDED")).toBeNull();
  });
  it("atraso só afeta conta ativa", () => {
    expect(proximoStatus("ativa", "PAYMENT_OVERDUE")).toBe("inadimplente");
    for (const s of ["trial", "suspensa", "cancelada", "inadimplente"] as const) expect(proximoStatus(s, "PAYMENT_OVERDUE")).toBeNull();
  });
  it("assinatura apagada cancela; evento desconhecido não faz nada", () => {
    expect(proximoStatus("ativa", "SUBSCRIPTION_DELETED")).toBe("cancelada");
    expect(proximoStatus("cancelada", "SUBSCRIPTION_DELETED")).toBeNull();
    expect(proximoStatus("ativa", "PAYMENT_CREATED")).toBeNull();
  });
});

describe("deveSuspender", () => {
  const agora = new Date("2026-12-30T12:00:00Z");
  it("só depois da carência", () => {
    expect(deveSuspender(null, agora)).toBe(false);
    expect(deveSuspender(new Date(agora.getTime() - (DIAS_DE_CARENCIA - 1) * 86_400_000).toISOString(), agora)).toBe(false);
    expect(deveSuspender(new Date(agora.getTime() - DIAS_DE_CARENCIA * 86_400_000).toISOString(), agora)).toBe(true);
  });
});

describe("primeiroVencimento e valor", () => {
  const agora = new Date("2026-12-20T15:00:00Z");
  it("usa o fim do trial se for depois de amanhã; senão amanhã", () => {
    expect(primeiroVencimento("2027-01-03T15:00:00Z", agora)).toBe("2027-01-03");
    expect(primeiroVencimento("2026-12-20T20:00:00Z", agora)).toBe("2026-12-21");
    expect(primeiroVencimento(null, agora)).toBe("2026-12-21");
  });
  it("centavos em reais", () => expect(valorEmReais(19900)).toBe(199));
});
