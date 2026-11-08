import { describe, expect, it, vi } from "vitest";
import { configDoEnv, consultarEstado, desconectar, estadoDoCorpo, obterQr } from "./evolution-conexao.server";

const cfg = { url: "https://evo.test", apiKey: "k", instance: "cobranca_site" };
const resp = (status: number, corpo: unknown) =>
  vi.fn(async () => new Response(JSON.stringify(corpo), { status })) as unknown as typeof fetch;

describe("configDoEnv", () => {
  it("aceita os dois nomes e tira a barra final", () => {
    expect(configDoEnv({ EVOLUTION_API_URL: "https://a.com/", EVOLUTION_API_KEY: "k", EVOLUTION_API_INSTANCE: "i" })).toEqual({ url: "https://a.com", apiKey: "k", instance: "i" });
    expect(configDoEnv({ EVOLUTION_URL: "https://a.com", EVOLUTION_API_KEY: "k", EVOLUTION_INSTANCE: "i" })?.instance).toBe("i");
  });
  it("null se faltar algo", () => {
    expect(configDoEnv({ EVOLUTION_API_URL: "https://a.com" })).toBeNull();
  });
});

describe("estado", () => {
  it("traduz open/connecting/close", () => {
    expect(estadoDoCorpo({ instance: { state: "open" } })).toBe("conectado");
    expect(estadoDoCorpo({ instance: { state: "connecting" } })).toBe("conectando");
    expect(estadoDoCorpo({ instance: { state: "close" } })).toBe("desconectado");
    expect(estadoDoCorpo({})).toBe("indisponivel");
  });
  it("404 = desconectado; erro de rede = indisponível", async () => {
    expect(await consultarEstado(cfg, resp(404, {}))).toBe("desconectado");
    expect(await consultarEstado(cfg, vi.fn(async () => { throw new Error("x"); }) as unknown as typeof fetch)).toBe("indisponivel");
  });
});

describe("obterQr", () => {
  it("devolve o QR", async () => {
    const r = await obterQr(cfg, resp(200, { base64: "data:image/png;base64,AAA", pairingCode: "ABCD1234" }));
    expect(r).toMatchObject({ ok: true, qr: "data:image/png;base64,AAA", codigoPareamento: "ABCD1234", estado: "conectando" });
  });
  it("cria a instância se não existir e tenta de novo", async () => {
    const f = vi.fn()
      .mockResolvedValueOnce(new Response("{}", { status: 404 }))
      .mockResolvedValueOnce(new Response("{}", { status: 201 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ base64: "q" }), { status: 200 }));
    const r = await obterQr(cfg, f as unknown as typeof fetch);
    expect(r).toMatchObject({ ok: true, qr: "q" });
    expect(f.mock.calls[1]![0]).toBe("https://evo.test/instance/create");
  });
  it("erro HTTP vira falha", async () => {
    expect(await obterQr(cfg, resp(500, {}))).toMatchObject({ ok: false });
  });
});

describe("desconectar", () => {
  it("ok e falha", async () => {
    expect(await desconectar(cfg, resp(200, {}))).toEqual({ ok: true });
    expect((await desconectar(cfg, resp(500, {}))).ok).toBe(false);
  });
});
