import { describe, expect, it, vi } from "vitest";
import { fakeSupabase, gravou } from "@/test/fake-supabase";
import { cifrar, decifrar, listarConexoes, salvarConexao, testarConexao } from "./trafego-pago.server";

const MESTRE = "uma-chave-mestra-bem-longa-com-mais-de-32-caracteres";
const TOKEN = "EAABsbCS1iHgBO".padEnd(40, "z");
const envioMeta = { conta_anuncios: "1234567890", pixel_id: "999888777", token: TOKEN };

describe("cifrar/decifrar", () => {
  it("ida e volta, sem o segredo em claro no texto", () => {
    const t = cifrar({ token: TOKEN }, MESTRE);
    expect(t).not.toContain(TOKEN);
    expect(decifrar(t, MESTRE)).toEqual({ token: TOKEN });
  });
  it("chave errada ou ausente não decifra", () => {
    const t = cifrar({ token: TOKEN }, MESTRE);
    expect(() => decifrar(t, "outra-chave-mestra-igualmente-longa-123456")).toThrow();
    expect(() => decifrar(t, undefined)).toThrow(/TRAFEGO_CRYPTO_KEY/);
    expect(() => cifrar({ a: "b" }, "curta")).toThrow(/TRAFEGO_CRYPTO_KEY/);
  });
});

describe("salvarConexao", () => {
  it("grava IDs em claro e o token só cifrado; a resposta traz só a máscara", async () => {
    const f = fakeSupabase({ trafego_conexoes: { data: null } });
    const r = await salvarConexao({ supabase: f.cliente, segredoMestre: MESTRE, userId: "u1" }, "meta", envioMeta);
    expect(r.ok).toBe(true);
    const linha = gravou(f.chamadas, "trafego_conexoes", "upsert")[0]!.args[0] as any;
    expect(linha.publicos).toEqual({ conta_anuncios: "act_1234567890", pixel_id: "999888777" });
    expect(JSON.stringify(linha)).not.toContain(TOKEN);
    expect(decifrar(linha.segredos_cifrados, MESTRE)).toEqual({ token: TOKEN });
    expect(linha.segredos_finais).toEqual({ token: TOKEN.slice(-4) });
    expect(JSON.stringify(r)).not.toContain(TOKEN);
  });
  it("sem a chave mestra no servidor: recusa e não grava", async () => {
    const f = fakeSupabase({ trafego_conexoes: { data: null } });
    await expect(salvarConexao({ supabase: f.cliente, segredoMestre: undefined }, "meta", envioMeta)).rejects.toThrow(/TRAFEGO_CRYPTO_KEY/);
    expect(gravou(f.chamadas, "trafego_conexoes", "upsert")).toHaveLength(0);
  });
  it("dados inválidos: devolve os erros por campo sem gravar", async () => {
    const f = fakeSupabase({ trafego_conexoes: { data: null } });
    const r = await salvarConexao({ supabase: f.cliente, segredoMestre: MESTRE }, "meta", { conta_anuncios: "", token: "x" });
    expect(r).toMatchObject({ ok: false });
    expect(gravou(f.chamadas, "trafego_conexoes", "upsert")).toHaveLength(0);
  });
  it("reenviar sem o token mantém o que já estava guardado", async () => {
    const existente = {
      plataforma: "meta", publicos: { conta_anuncios: "act_1234567890" }, segredos_cifrados: cifrar({ token: TOKEN }, MESTRE),
      segredos_chaves: ["token"], segredos_finais: { token: TOKEN.slice(-4) },
    };
    const f = fakeSupabase({ trafego_conexoes: { data: existente } });
    const r = await salvarConexao({ supabase: f.cliente, segredoMestre: MESTRE }, "meta", { conta_anuncios: "1234567890", pixel_id: "555666777" });
    expect(r.ok).toBe(true);
    const linha = gravou(f.chamadas, "trafego_conexoes", "upsert")[0]!.args[0] as any;
    expect(decifrar(linha.segredos_cifrados, MESTRE)).toEqual({ token: TOKEN });
  });
});

describe("listarConexoes", () => {
  it("nunca devolve segredo", async () => {
    const f = fakeSupabase({
      trafego_conexoes: { data: [{ plataforma: "meta", publicos: { conta_anuncios: "act_1234567890" }, segredos_chaves: ["token"], segredos_finais: { token: "zzzz" }, teste_ok: null }] },
    });
    const r = await listarConexoes({ supabase: f.cliente, segredoMestre: MESTRE });
    expect(r.chaveConfigurada).toBe(true);
    expect(r.conexoes[0]!.segredos).toEqual({ token: "••••••••zzzz" });
    expect(r.conexoes[1]!.situacao).toBe("nao_configurada");
  });
  it("sem chave mestra, avisa", async () => {
    const f = fakeSupabase({ trafego_conexoes: { data: [] } });
    expect((await listarConexoes({ supabase: f.cliente, segredoMestre: "" })).chaveConfigurada).toBe(false);
  });
});

describe("testarConexao", () => {
  const guardada = () => ({
    plataforma: "meta", publicos: { conta_anuncios: "act_1234567890" }, segredos_cifrados: cifrar({ token: TOKEN }, MESTRE),
    segredos_chaves: ["token"], segredos_finais: { token: "zzzz" }, teste_ok: null,
  });
  it("sucesso: usa o token no cabeçalho (não na URL) e registra", async () => {
    const f = fakeSupabase({ trafego_conexoes: { data: guardada() } });
    const fetchFn = vi.fn(async () => new Response(JSON.stringify({ name: "FlowFight Academy" }), { status: 200 }));
    const r = await testarConexao({ supabase: f.cliente, segredoMestre: MESTRE, fetchFn: fetchFn as any }, "meta");
    expect(r).toEqual({ ok: true, mensagem: 'Conectado à conta "FlowFight Academy".' });
    const [url, init] = fetchFn.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).not.toContain(TOKEN);
    expect((init.headers as Record<string, string>)["Authorization"]).toBe(`Bearer ${TOKEN}`);
    expect(gravou(f.chamadas, "trafego_conexoes", "update")[0]!.args[0]).toMatchObject({ teste_ok: true });
  });
  it("recusa do Meta: ok false e a mensagem não vaza o token", async () => {
    const f = fakeSupabase({ trafego_conexoes: { data: guardada() } });
    const fetchFn = vi.fn(async () => new Response(JSON.stringify({ error: { message: `Token ${TOKEN} inválido` } }), { status: 400 }));
    const r = await testarConexao({ supabase: f.cliente, segredoMestre: MESTRE, fetchFn: fetchFn as any }, "meta");
    expect(r.ok).toBe(false);
    expect(r.mensagem).not.toContain(TOKEN);
  });
  it("sem dados completos não chama a rede", async () => {
    const f = fakeSupabase({ trafego_conexoes: { data: null } });
    const fetchFn = vi.fn();
    const r = await testarConexao({ supabase: f.cliente, segredoMestre: MESTRE, fetchFn: fetchFn as any }, "google");
    expect(r.ok).toBe(false);
    expect(fetchFn).not.toHaveBeenCalled();
  });
  it("falha de rede vira mensagem amigável", async () => {
    const f = fakeSupabase({ trafego_conexoes: { data: guardada() } });
    const r = await testarConexao({ supabase: f.cliente, segredoMestre: MESTRE, fetchFn: (async () => { throw new Error("boom"); }) as any }, "meta");
    expect(r).toMatchObject({ ok: false });
  });
});
