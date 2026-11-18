import { describe, expect, it } from "vitest";
import { configRepasse, decidirSaque, mesmaChave, recebimentoDoEvento, repasseDevido, somarValores, type ConfigRepasse } from "./repasse";

const cfg: ConfigRepasse = { ligado: true, chave: "pixprogressivect@gmail.com", tipo: "EMAIL" };

describe("repasseDevido", () => {
  it("só nos dias 6, 11, 16, 21 e 26, ou no dia seguinte se o servidor falhou", () => {
    expect(repasseDevido("2026-11-06", 600)).toBe("2026-11-06");
    expect(repasseDevido("2026-11-10", 600)).toBe("2026-11-06");
    expect(repasseDevido("2026-11-11", 600)).toBe("2026-11-11");
    expect(repasseDevido("2026-11-26", 600)).toBe("2026-11-26");
    expect(repasseDevido("2026-11-30", 600)).toBe("2026-11-26");
  });
  it("dias 1 a 5 não têm repasse", () => {
    for (const d of ["01", "02", "05"]) expect(repasseDevido(`2026-12-${d}`, 600)).toBeNull();
  });
  it("antes das 09:00 espera", () => {
    expect(repasseDevido("2026-11-06", 8 * 60 + 59)).toBeNull();
    expect(repasseDevido("2026-11-06", 9 * 60)).toBe("2026-11-06");
  });
});

describe("configRepasse", () => {
  it("padrão desligado", () => {
    expect(configRepasse({}).ligado).toBe(false);
    expect(configRepasse({ REPASSE_LIGADO: "sim" }).ligado).toBe(false);
    expect(configRepasse({ REPASSE_PIX_CHAVE: "a@b.com" }).ligado).toBe(false);
  });
  it("liga só com sim e chave, tipo padrão EMAIL", () => {
    const c = configRepasse({ REPASSE_LIGADO: "SIM", REPASSE_PIX_CHAVE: " pixprogressivect@gmail.com " });
    expect(c).toEqual({ ligado: true, chave: "pixprogressivect@gmail.com", tipo: "EMAIL" });
    expect(configRepasse({ REPASSE_PIX_TIPO: "xx" }).tipo).toBe("EMAIL");
  });
});

describe("recebimentoDoEvento", () => {
  const base = { id: "pay_1", status: "RECEIVED", value: 150, netValue: 148.01, billingType: "PIX", paymentDate: "2026-11-05" };
  it("usa o valor líquido", () => {
    expect(recebimentoDoEvento(base, "2026-11-06")).toEqual({ asaasPaymentId: "pay_1", valorBruto: 150, valorLiquido: 148.01, forma: "PIX", recebidoEm: "2026-11-05" });
  });
  it("ignora baixa manual, confirmação de cartão e dados inválidos", () => {
    expect(recebimentoDoEvento({ ...base, status: "RECEIVED_IN_CASH" }, "2026-11-06")).toBeNull();
    expect(recebimentoDoEvento({ ...base, status: "CONFIRMED" }, "2026-11-06")).toBeNull();
    expect(recebimentoDoEvento({ ...base, value: 0 }, "2026-11-06")).toBeNull();
    expect(recebimentoDoEvento({ status: "RECEIVED", value: 10 }, "2026-11-06")).toBeNull();
    expect(recebimentoDoEvento(null, "2026-11-06")).toBeNull();
  });
  it("sem líquido válido usa o bruto (nunca repassa a mais)", () => {
    expect(recebimentoDoEvento({ ...base, netValue: 999 }, "2026-11-06")?.valorLiquido).toBe(150);
    expect(recebimentoDoEvento({ ...base, netValue: undefined, paymentDate: undefined }, "2026-11-06")).toMatchObject({ valorLiquido: 150, recebidoEm: "2026-11-06" });
  });
});

describe("somarValores", () => {
  it("soma sem erro de ponto flutuante", () => {
    expect(somarValores([0.1, 0.2])).toBe(0.3);
    expect(somarValores([148.01, 98.01, 1.98])).toBe(248);
  });
});

describe("decidirSaque", () => {
  const repasse = { id: "r1", valor: 248, status: "em_andamento", somaDoLivro: 248 };
  const pedido = { type: "TRANSFER", transfer: { id: "t1", value: 248, externalReference: "r1", pixAddressKey: "PixProgressivect@gmail.com" } };
  it("aprova a transferência que o portal pediu", () => {
    expect(decidirSaque(pedido, repasse, cfg)).toEqual({ aprovar: true });
    expect(decidirSaque({ ...pedido, transfer: { ...pedido.transfer, pixAddressKey: undefined } }, repasse, cfg)).toEqual({ aprovar: true });
  });
  it("recusa desligado, outro tipo, desconhecida e repasse fechado", () => {
    expect(decidirSaque(pedido, repasse, { ...cfg, ligado: false }).aprovar).toBe(false);
    expect(decidirSaque({ ...pedido, type: "BILL" }, repasse, cfg).aprovar).toBe(false);
    expect(decidirSaque(pedido, null, cfg).aprovar).toBe(false);
    expect(decidirSaque(pedido, { ...repasse, status: "concluido" }, cfg).aprovar).toBe(false);
    expect(decidirSaque(null, repasse, cfg).aprovar).toBe(false);
  });
  it("recusa valor ou chave diferentes, ou livro que não fecha", () => {
    expect(decidirSaque({ ...pedido, transfer: { ...pedido.transfer, value: 300 } }, repasse, cfg).aprovar).toBe(false);
    expect(decidirSaque({ ...pedido, transfer: { ...pedido.transfer, pixAddressKey: "outro@x.com" } }, repasse, cfg).aprovar).toBe(false);
    expect(decidirSaque({ ...pedido, transfer: { ...pedido.transfer, bankAccount: { pixAddressKey: "outro@x.com" }, pixAddressKey: undefined } }, repasse, cfg).aprovar).toBe(false);
    expect(decidirSaque(pedido, { ...repasse, somaDoLivro: 100 }, cfg).aprovar).toBe(false);
  });
});

describe("mesmaChave", () => {
  it("ignora maiúsculas e espaços, recusa vazio", () => {
    expect(mesmaChave(" A@B.com ", "a@b.com")).toBe(true);
    expect(mesmaChave("", "")).toBe(false);
    expect(mesmaChave(null, "a")).toBe(false);
  });
});
