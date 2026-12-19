import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fakeSupabase } from "@/test/fake-supabase";
import { comAcademia } from "@/lib/tenant.server";
import { ACADEMIA_PADRAO_ID } from "@/lib/academia";

const estado = vi.hoisted(() => ({ cliente: null as unknown, bruto: null as unknown }));
vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: new Proxy({}, { get: (_t, p) => (estado.cliente as Record<string, unknown>)[p as string] }),
  supabaseAdminBruto: new Proxy({}, { get: (_t, p) => (estado.bruto as Record<string, unknown>)[p as string] }),
}));

import { envDaAcademia, salvarWhatsApp, academiaDoTokenDoWebhook, chaveDoAsaasOuNull, hashDoToken, limparCacheDeIntegracoes, removerAsaas, salvarAsaas, statusDoAsaas } from "./integracoes.server";

const MESTRE = "x".repeat(40);
const OUTRA = "22222222-0000-0000-0000-000000000002";

beforeEach(() => {
  limparCacheDeIntegracoes();
  vi.stubEnv("SEGREDOS_CRYPTO_KEY", MESTRE);
  vi.stubEnv("ASAAS_API_KEY", "chave-global-do-env-123456");
});
afterEach(() => vi.unstubAllEnvs());

/** Salva pelo serviço e devolve o que foi gravado (como o banco devolveria). */
async function gravada(apiKey: string) {
  const f = fakeSupabase({ academia_integracoes: { data: null } });
  estado.cliente = f.cliente;
  const { tokenDoWebhook } = await comAcademia(OUTRA, () => salvarAsaas(apiKey));
  const linha = f.chamadas.find((c) => c.metodo === "upsert")!.args[0] as Record<string, unknown>;
  return { tokenDoWebhook, linha, f };
}

describe("salvarAsaas", () => {
  it("cifra a chave (nunca em claro), guarda só os 4 últimos e o HASH do token do webhook", async () => {
    const { tokenDoWebhook, linha, f } = await gravada("aact_chave_da_academia_9999");
    expect(String(linha["segredos_cifrados"])).toMatch(/^v1\./);
    expect(JSON.stringify(linha)).not.toContain("aact_chave_da_academia");
    expect(linha["publicos"]).toEqual({ chaveFinal: "9999" });
    expect(linha["token_webhook_hash"]).toBe(hashDoToken(tokenDoWebhook));
    expect(JSON.stringify(linha)).not.toContain(tokenDoWebhook);
    expect(f.chamadas.find((c) => c.metodo === "upsert")!.args[1]).toEqual({ onConflict: "academia_id,provedor" });
  });
  it("recusa chave curta ou com espaço", async () => {
    estado.cliente = fakeSupabase({}).cliente;
    await expect(comAcademia(OUTRA, () => salvarAsaas("curta"))).rejects.toThrow(/inválida/);
    await expect(comAcademia(OUTRA, () => salvarAsaas("tem espaco dentro da chave aqui"))).rejects.toThrow(/inválida/);
  });
  it("sem a chave de cifragem do servidor NÃO grava", async () => {
    vi.stubEnv("SEGREDOS_CRYPTO_KEY", "");
    vi.stubEnv("TRAFEGO_CRYPTO_KEY", "");
    estado.cliente = fakeSupabase({}).cliente;
    await expect(comAcademia(OUTRA, () => salvarAsaas("aact_chave_da_academia_9999"))).rejects.toThrow(/cifragem/);
  });
});

describe("chaveDoAsaasOuNull", () => {
  it("usa a chave PRÓPRIA da academia, decifrada", async () => {
    const { linha } = await gravada("aact_chave_da_academia_9999");
    estado.cliente = fakeSupabase({ academia_integracoes: { data: { segredos_cifrados: linha["segredos_cifrados"] } } }).cliente;
    expect(await comAcademia(OUTRA, () => chaveDoAsaasOuNull())).toBe("aact_chave_da_academia_9999");
  });
  it("academia que não é a nº 1 e sem chave própria NÃO cai na chave global", async () => {
    estado.cliente = fakeSupabase({ academia_integracoes: { data: null } }).cliente;
    expect(await comAcademia(OUTRA, () => chaveDoAsaasOuNull())).toBeNull();
  });
  it("a academia nº 1 sem chave própria usa a global do .env", async () => {
    estado.cliente = fakeSupabase({ academia_integracoes: { data: null } }).cliente;
    expect(await comAcademia(ACADEMIA_PADRAO_ID, () => chaveDoAsaasOuNull())).toBe("chave-global-do-env-123456");
  });
  it("guarda por academia (uma consulta por academia)", async () => {
    const f = fakeSupabase({ academia_integracoes: { data: null } });
    estado.cliente = f.cliente;
    await comAcademia(OUTRA, () => chaveDoAsaasOuNull());
    await comAcademia(OUTRA, () => chaveDoAsaasOuNull());
    expect(f.chamadas.filter((c) => c.metodo === "maybeSingle").length).toBe(1);
  });
});

describe("token do webhook e status", () => {
  it("acha a academia pelo hash do token (nunca pelo token em claro)", async () => {
    const f = fakeSupabase({ academia_integracoes: { data: { academia_id: OUTRA } } });
    estado.bruto = f.cliente;
    expect(await academiaDoTokenDoWebhook("meu-token")).toBe(OUTRA);
    const eqs = f.chamadas.filter((c) => c.metodo === "eq").map((c) => c.args);
    expect(eqs).toContainEqual(["token_webhook_hash", hashDoToken("meu-token")]);
    expect(JSON.stringify(f.chamadas)).not.toContain('"meu-token"');
    expect(await academiaDoTokenDoWebhook(null)).toBeNull();
  });
  it("status mostra só o final da chave e se há chave de cifragem", async () => {
    estado.cliente = fakeSupabase({ academia_integracoes: { data: { publicos: { chaveFinal: "9999" } } } }).cliente;
    const s = await comAcademia(OUTRA, () => statusDoAsaas());
    expect(s).toEqual({ configurado: true, chaveFinal: "9999", usaChaveGlobal: false, chaveDeCifragemConfigurada: true });
  });
  it("remover apaga só o provedor do Asaas", async () => {
    const f = fakeSupabase({});
    estado.cliente = f.cliente;
    await comAcademia(OUTRA, () => removerAsaas());
    expect(f.chamadas.find((c) => c.metodo === "eq" && c.args[0] === "provedor")?.args).toEqual(["provedor", "asaas"]);
  });
});

describe("WhatsApp por academia (envDaAcademia)", () => {
  it("a academia nº 1 usa o env do servidor", async () => {
    expect(await comAcademia(ACADEMIA_PADRAO_ID, () => envDaAcademia())).toBe(process.env);
  });
  it("outra academia sem WhatsApp próprio fica TUDO desligado (nunca o número do dono do SaaS)", async () => {
    estado.cliente = fakeSupabase({ academia_integracoes: { data: null } }).cliente;
    const env = await comAcademia(OUTRA, () => envDaAcademia());
    expect(env["WHATSAPP_PROVIDER"]).toBe("desligado");
    expect(env["LOJA_AVISO_WHATSAPP"]).toBe("desligado");
    expect(env["EMAIL_PROVIDER"]).toBe("desligado");
    expect(env["YOUDRAW_API_KEY"]).toBeUndefined();
    expect(env["EVOLUTION_API_KEY"]).toBeUndefined();
  });
  it("com WhatsApp próprio usa a Evolution dela, decifrada, e o número do dono dela", async () => {
    const f = fakeSupabase({});
    estado.cliente = f.cliente;
    await comAcademia(OUTRA, () => salvarWhatsApp({ url: "https://evo.exemplo.com/", instance: "minha", apiKey: "chave-evolution-1", numeroDono: "(11) 98888-7777" }));
    const linha = f.chamadas.find((c) => c.metodo === "upsert")!.args[0] as Record<string, any>;
    expect(JSON.stringify(linha)).not.toContain("chave-evolution-1");
    expect(linha["publicos"]).toEqual({ url: "https://evo.exemplo.com", instance: "minha", numeroDono: "5511988887777" });
    estado.cliente = fakeSupabase({ academia_integracoes: { data: { segredos_cifrados: linha["segredos_cifrados"], publicos: linha["publicos"] } } }).cliente;
    const env = await comAcademia(OUTRA, () => envDaAcademia());
    expect(env).toMatchObject({ WHATSAPP_PROVIDER: "evolution", EVOLUTION_URL: "https://evo.exemplo.com", EVOLUTION_INSTANCE: "minha", EVOLUTION_API_KEY: "chave-evolution-1", LOJA_AVISO_WHATSAPP: "5511988887777" });
  });
  it("recusa endereço sem https", async () => {
    estado.cliente = fakeSupabase({}).cliente;
    await expect(comAcademia(OUTRA, () => salvarWhatsApp({ url: "http://evo.exemplo.com", instance: "x", apiKey: "chave-evolution-1" }))).rejects.toThrow(/https/);
  });
});
