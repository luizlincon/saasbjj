import { describe, expect, it } from "vitest";
import { configDaAcademia, mascarar, normalizarChavePix, recebimentoLigado, validarRecebimento } from "./recebimento";

const CPF = "52998224725";
const env = { RECEBIMENTO_FLOWFIGHT: "sim", ASAAS_API_KEY: "x" };

describe("recebimento pelo FlowFight", () => {
  it("valida nome, CPF e chave Pix", () => {
    const ok = validarRecebimento({ nome: "  Maria   da Silva ", cpf: "529.982.247-25", pixTipo: "PHONE", pixChave: "+55 (61) 99999-8888" });
    expect(ok).toEqual({ ok: true, valor: { nome: "Maria da Silva", cpf: CPF, pixTipo: "PHONE", pixChave: "61999998888" } });
    expect(validarRecebimento({ nome: "Maria", cpf: CPF, pixTipo: "CPF", pixChave: CPF }).ok).toBe(false);
    expect(validarRecebimento({ nome: "Maria Silva", cpf: "11111111111", pixTipo: "CPF", pixChave: CPF }).ok).toBe(false);
    expect(normalizarChavePix("EMAIL", "nao-e-email")).toBeNull();
    expect(normalizarChavePix("EVP", "123")).toBeNull();
  });
  it("nasce desligado", () => {
    expect(recebimentoLigado({})).toBe(false);
    expect(recebimentoLigado({ RECEBIMENTO_FLOWFIGHT: "sim" })).toBe(false);
    expect(recebimentoLigado(env)).toBe(true);
  });
  it("segura o repasse por 24 h depois de trocar a chave", () => {
    const agora = new Date("2026-12-26T12:00:00Z");
    const linha = (atualizado_em: string) => ({ pix_tipo: "CPF", pix_chave: CPF, atualizado_em });
    expect(configDaAcademia(env, linha("2026-12-26T00:00:00Z"), agora).ligado).toBe(false);
    expect(configDaAcademia(env, linha("2026-12-25T11:00:00Z"), agora)).toEqual({ ligado: true, chave: CPF, tipo: "CPF" });
    expect(configDaAcademia({}, linha("2026-12-01T00:00:00Z"), agora).ligado).toBe(false);
    expect(configDaAcademia(env, null, agora).ligado).toBe(false);
  });
  it("mascara o que volta para a tela", () => {
    expect(mascarar(CPF)).toBe("•••• 4725");
  });
});
