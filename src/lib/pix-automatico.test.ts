import { describe, expect, it } from "vitest";
import {
  extrairAutorizacao,
  LEGENDA_PIX_AUTOMATICO,
  limiteMinimoSugerido,
  novoContrato,
  situacaoDoEvento,
} from "./pix-automatico";

describe("pix automático", () => {
  it("contrato_cabe_em_35_e_e_novo_a_cada_vez", () => {
    const a = novoContrato();
    expect(a).toMatch(/^[0-9a-f]{32}$/);
    expect(a).not.toBe(novoContrato());
  });
  it("evento_vira_situacao", () => {
    expect(situacaoDoEvento("PIX_AUTOMATIC_RECURRING_AUTHORIZATION_ACTIVATED")).toBe("ativa");
    expect(situacaoDoEvento("PIX_AUTOMATIC_RECURRING_AUTHORIZATION_REFUSED")).toBe("recusada");
    expect(situacaoDoEvento("PIX_AUTOMATIC_RECURRING_AUTHORIZATION_CANCELLED")).toBe("cancelada");
    expect(situacaoDoEvento("PAYMENT_RECEIVED")).toBeNull();
  });
  it("acha_a_autorizacao_em_qualquer_chave_do_corpo", () => {
    const a = { id: "auth_1", contractId: "c1", frequency: "MONTHLY", status: "ACTIVE" };
    expect(extrairAutorizacao({ event: "X", pixAutomaticRecurringAuthorization: a })).toEqual({ id: "auth_1", contractId: "c1" });
    expect(extrairAutorizacao({ event: "X", dados: { dentro: a } })).toEqual({ id: "auth_1", contractId: "c1" });
    expect(extrairAutorizacao({ event: "X", payment: { id: "pay_1" } })).toBeNull();
  });
  it("limite_minimo_comporta_reajuste", () => {
    expect(limiteMinimoSugerido(130)).toBe(195);
    expect(limiteMinimoSugerido(110)).toBe(165);
  });
  it("legenda_nao_promete_o_que_o_sistema_nao_faz", () => {
    const texto = [...LEGENDA_PIX_AUTOMATICO.passos, LEGENDA_PIX_AUTOMATICO.aviso].join(" ");
    expect(texto).not.toMatch(/asaas/i);
    expect(texto).not.toMatch(/R\$/);
    expect(LEGENDA_PIX_AUTOMATICO.passos).toHaveLength(4);
  });
});
