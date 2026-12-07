import { describe, expect, it } from "vitest";
import { DEFINICOES, erroDoCampo, limparValor, mascarar, situacaoDaConexao, validarEnvio } from "./trafego-pago";

describe("limparValor", () => {
  it("tira espaços, aspas e Bearer do token", () => {
    expect(limparValor("token", '  "Bearer EAAB 123\n456" ')).toBe("EAAB123456");
  });
  it("completa o act_ da conta Meta e tira lixo", () => {
    expect(limparValor("conta_anuncios", "1234567890")).toBe("act_1234567890");
    expect(limparValor("conta_anuncios", "ACT_123 456")).toBe("act_123456");
    expect(limparValor("conta_anuncios", "abc")).toBe("");
  });
  it("ID do Google Ads sem hífens", () => {
    expect(limparValor("customer_id", "123-456-7890")).toBe("1234567890");
  });
});

describe("erroDoCampo", () => {
  it("valida formatos", () => {
    expect(erroDoCampo("customer_id", "123")).toMatch(/10 dígitos/);
    expect(erroDoCampo("customer_id", "1234567890")).toBeNull();
    expect(erroDoCampo("token", "curto")).toMatch(/curto/);
    expect(erroDoCampo("client_id", "abc")).toMatch(/googleusercontent/);
    expect(erroDoCampo("pixel_id", "")).toBeNull();
  });
});

describe("validarEnvio", () => {
  it("Meta completa: separa públicos e segredos", () => {
    const r = validarEnvio("meta", { conta_anuncios: "123456789", pixel_id: "111222333", token: "EAAB".padEnd(30, "x") });
    expect(r.ok).toBe(true);
    expect(r.publicos).toEqual({ conta_anuncios: "act_123456789", pixel_id: "111222333" });
    expect(Object.keys(r.segredos)).toEqual(["token"]);
  });
  it("segredo em branco mantém o guardado; sem guardado é obrigatório", () => {
    expect(validarEnvio("meta", { conta_anuncios: "123456789" }, ["token"]).ok).toBe(true);
    expect(validarEnvio("meta", { conta_anuncios: "123456789" }, []).erros["token"]).toBe("Obrigatório.");
  });
  it("Google exige os seis dados principais", () => {
    const r = validarEnvio("google", {});
    expect(Object.keys(r.erros).sort()).toEqual(["client_id", "client_secret", "customer_id", "developer_token", "refresh_token"]);
  });
});

describe("mascarar e situação", () => {
  it("nunca devolve o segredo inteiro", () => {
    expect(mascarar("EAAB1234567890abcdef")).toBe("••••••••cdef");
    expect(mascarar("curto")).toBe("••••••••");
  });
  it("situação da conexão", () => {
    const todosMeta = DEFINICOES.meta.campos.filter((c) => c.obrigatorio);
    const pub = todosMeta.filter((c) => !c.segredo).map((c) => c.chave);
    const seg = todosMeta.filter((c) => c.segredo).map((c) => c.chave);
    expect(situacaoDaConexao("meta", { publicos: [], segredos: [] }, { ok: null })).toBe("nao_configurada");
    expect(situacaoDaConexao("meta", { publicos: pub, segredos: [] }, { ok: null })).toBe("incompleta");
    expect(situacaoDaConexao("meta", { publicos: pub, segredos: seg }, { ok: null })).toBe("salva");
    expect(situacaoDaConexao("meta", { publicos: pub, segredos: seg }, { ok: true })).toBe("conectada");
    expect(situacaoDaConexao("meta", { publicos: pub, segredos: seg }, { ok: false })).toBe("com_erro");
  });
});
