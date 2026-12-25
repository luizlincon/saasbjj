import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fakeSupabase } from "@/test/fake-supabase";
import { comAcademia } from "@/lib/tenant.server";
import { ACADEMIA_PADRAO_ID } from "@/lib/academia";

const estado = vi.hoisted(() => ({ cliente: null as unknown, bruto: null as unknown }));
vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: new Proxy({}, { get: (_t, p) => (estado.cliente as Record<string, unknown>)[p as string] }),
  supabaseAdminBruto: new Proxy({}, { get: (_t, p) => (estado.bruto as Record<string, unknown>)[p as string] }),
}));

import { academiaDoTokenDoWebhook, chaveDoAsaasOuNull, criarSubcontaDaAcademia, splitDaComissao, hashDoToken, limparCacheDeIntegracoes, removerAsaas, salvarAsaas, statusDoAsaas } from "./integracoes.server";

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
    expect(s).toEqual({ configurado: true, chaveFinal: "9999", usaChaveGlobal: false, chaveDeCifragemConfigurada: true, subconta: false, podeCriarSubconta: false });
  });
  it("remover apaga só o provedor do Asaas", async () => {
    const f = fakeSupabase({});
    estado.cliente = f.cliente;
    await comAcademia(OUTRA, () => removerAsaas());
    expect(f.chamadas.find((c) => c.metodo === "eq" && c.args[0] === "provedor")?.args).toEqual(["provedor", "asaas"]);
  });
});

describe('subconta Asaas da academia', () => {
  const entrada = { nome: 'Academia Tatame Ltda', email: 'dono@tatame.com.br', cpfCnpj: '11.222.333/0001-81', telefone: '(11) 91234-5678', cep: '01310-100', endereco: 'Av. Paulista', numero: '1000', bairro: 'Bela Vista', faturamentoMensal: 15000, tipoEmpresa: 'LIMITED' as const };
  const conta = { id: 'acc_1', apiKey: 'aact_subconta_chave_abcd', walletId: 'wallet-1234-abcd' };
  const deps = () => ({ criarSubconta: vi.fn(async () => conta), registrarWebhook: vi.fn(async () => ({})) });

  beforeEach(() => vi.stubEnv('SAAS_ASAAS_API_KEY', 'chave-da-conta-mae-123456'));

  it('abre a conta, guarda a chave CIFRADA e o walletId, e cadastra o webhook sozinho', async () => {
    const f = fakeSupabase({ academia_integracoes: { data: null } });
    estado.cliente = f.cliente;
    const d = deps();
    const r = await comAcademia(OUTRA, () => criarSubcontaDaAcademia(entrada, d as never));
    expect(r).toEqual({ webhookAutomatico: true, tokenDoWebhook: null, emailDeAtivacao: 'dono@tatame.com.br' });
    const linha = f.chamadas.find((c) => c.metodo === 'upsert')!.args[0] as Record<string, unknown>;
    expect(JSON.stringify(linha)).not.toContain('aact_subconta_chave');
    expect(String(linha['segredos_cifrados'])).toMatch(/^v1\./);
    expect(linha['publicos']).toMatchObject({ subconta: true, walletId: 'wallet-1234-abcd', chaveFinal: 'abcd' });
    expect(d.registrarWebhook).toHaveBeenCalledWith(conta.apiKey, expect.objectContaining({ authToken: expect.any(String) }));
  });

  it('se o webhook falhar, a conta continua criada e o token volta para configurar à mão', async () => {
    estado.cliente = fakeSupabase({ academia_integracoes: { data: null } }).cliente;
    const d = { ...deps(), registrarWebhook: vi.fn(async () => { throw new Error('x'); }) };
    const r = await comAcademia(OUTRA, () => criarSubcontaDaAcademia(entrada, d as never));
    expect(r.webhookAutomatico).toBe(false);
    expect(r.tokenDoWebhook).toMatch(/^[0-9a-f]{48}$/);
  });

  it('dados inválidos, conta-mãe ausente ou academia que já tem Asaas: nada é criado', async () => {
    estado.cliente = fakeSupabase({ academia_integracoes: { data: null } }).cliente;
    const d = deps();
    await expect(comAcademia(OUTRA, () => criarSubcontaDaAcademia({ ...entrada, cpfCnpj: '123' }, d as never))).rejects.toThrow();
    vi.stubEnv('SAAS_ASAAS_API_KEY', '');
    await expect(comAcademia(OUTRA, () => criarSubcontaDaAcademia(entrada, d as never))).rejects.toThrow('não está disponível');
    vi.stubEnv('SAAS_ASAAS_API_KEY', 'chave-da-conta-mae-123456');
    estado.cliente = fakeSupabase({ academia_integracoes: { data: { publicos: { chaveFinal: '1111' } } } }).cliente;
    await expect(comAcademia(OUTRA, () => criarSubcontaDaAcademia(entrada, d as never))).rejects.toThrow('já tem');
    expect(d.criarSubconta).not.toHaveBeenCalled();
  });

  it('falha ao gravar depois de criar: o erro traz o código da conta e NUNCA a chave', async () => {
    estado.cliente = fakeSupabase({ academia_integracoes: (metodos: string[]) => (metodos.includes('upsert') ? { data: null, error: new Error('banco') } : { data: null }) }).cliente;
    const d = deps();
    await expect(comAcademia(OUTRA, () => criarSubcontaDaAcademia(entrada, d as never))).rejects.toThrow('acc_1');
  });
});

describe('splitDaComissao', () => {
  const linha = (subconta: boolean) => ({ academia_integracoes: { data: { segredos_cifrados: null, publicos: { subconta } } } });

  it('sem variáveis no .env: sem split', async () => {
    estado.cliente = fakeSupabase(linha(true)).cliente;
    expect(await comAcademia(OUTRA, () => splitDaComissao())).toBeUndefined();
  });
  it('subconta + variáveis: manda a comissão para a carteira da plataforma', async () => {
    vi.stubEnv('SAAS_COMISSAO_PERCENTUAL', '2,5');
    vi.stubEnv('SAAS_ASAAS_WALLET_ID', '0a1b2c3d-1111-2222-3333-444455556666');
    estado.cliente = fakeSupabase(linha(true)).cliente;
    expect(await comAcademia(OUTRA, () => splitDaComissao())).toEqual([{ walletId: '0a1b2c3d-1111-2222-3333-444455556666', percentualValue: 2.5 }]);
  });
  it('academia que colou a PRÓPRIA chave (não é subconta) nunca recebe split', async () => {
    vi.stubEnv('SAAS_COMISSAO_PERCENTUAL', '2');
    vi.stubEnv('SAAS_ASAAS_WALLET_ID', '0a1b2c3d-1111-2222-3333-444455556666');
    estado.cliente = fakeSupabase(linha(false)).cliente;
    expect(await comAcademia(OUTRA, () => splitDaComissao())).toBeUndefined();
  });
});

describe('P0 subconta/salvar/remover', () => {
  const entrada = { nome: 'Academia Tatame Ltda', email: 'dono@tatame.com.br', cpfCnpj: '11.222.333/0001-81', telefone: '(11) 91234-5678', cep: '01310-100', endereco: 'Av. Paulista', numero: '1000', bairro: 'Bela Vista', faturamentoMensal: 15000, tipoEmpresa: 'LIMITED' as const };
  beforeEach(() => vi.stubEnv('SAAS_ASAAS_API_KEY', 'chave-da-conta-mae-123456'));

  it('claim recente de outra tentativa recusa sem criar segunda subconta', async () => {
    const agora = new Date().toISOString();
    estado.cliente = fakeSupabase({
      academia_integracoes: (metodos: string[]) =>
        metodos.includes('insert')
          ? { error: { code: '23505', message: 'duplicate' } }
          : { data: { publicos: { subcontaCriandoEm: agora }, atualizado_em: agora } },
    }).cliente;
    const criarSubconta = vi.fn(async () => ({ id: 'acc_2', apiKey: 'aact_x_1234', walletId: 'w' }));
    await expect(comAcademia(OUTRA, () => criarSubcontaDaAcademia(entrada, { criarSubconta, registrarWebhook: vi.fn() } as never))).rejects.toThrow(/em andamento/);
    expect(criarSubconta).not.toHaveBeenCalled();
  });

  it('salvarAsaas preserva subconta/walletId e registra webhook novo antes de gravar', async () => {
    const f = fakeSupabase({ academia_integracoes: { data: { publicos: { subconta: true, walletId: 'wallet-1', contaId: 'acc_1', chaveFinal: '1111' } } } });
    estado.cliente = f.cliente;
    const registrarWebhook = vi.fn(async () => ({}));
    const { tokenDoWebhook } = await comAcademia(OUTRA, () => salvarAsaas('aact_nova_chave_2222', { registrarWebhook: registrarWebhook as never }));
    expect(registrarWebhook).toHaveBeenCalledWith('aact_nova_chave_2222', expect.objectContaining({ authToken: tokenDoWebhook }));
    const linha = f.chamadas.find((c) => c.metodo === 'upsert')!.args[0] as Record<string, unknown>;
    expect(linha['publicos']).toMatchObject({ subconta: true, walletId: 'wallet-1', contaId: 'acc_1', chaveFinal: '2222' });
  });

  it('sem contexto, chaveDoAsaasOuNull não cai na global', async () => {
    estado.cliente = fakeSupabase({}).cliente;
    expect(await chaveDoAsaasOuNull()).toBeNull();
  });
});
