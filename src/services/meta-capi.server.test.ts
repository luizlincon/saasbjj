import { describe, expect, it, vi } from "vitest";
import { memSupabase, type Tabelas } from "@/test/mem-supabase";
import { cifrar } from "./trafego-pago.server";
import { enviarCheckoutSemFalhar, enviarCompraSemFalhar, enviarLeadSemFalhar, pixelPublico } from "./meta-capi.server";

const MESTRE = "x".repeat(40);
const TOKEN = "EAAB" + "t".repeat(40);
const AGORA = new Date("2026-12-10T12:00:00Z");
const TAXA = "Taxa de matrícula";

const conexao = (publicos: Record<string, string> = { pixel_id: "1234567890123456" }) => ({
  plataforma: "meta",
  publicos,
  segredos_cifrados: cifrar({ token: TOKEN }, MESTRE),
});

const mem = (bd: Tabelas) => memSupabase(bd, { unico: { rastreio_atribuicoes: [["enrollment_id"], ["experimental_id"]] } }).cliente as never;

const ok = () => vi.fn(async () => new Response(JSON.stringify({ events_received: 1 }), { status: 200 }));
const deps = (fetchFn: typeof fetch) => ({ fetchFn, segredoMestre: MESTRE, agora: () => AGORA });

const RASTREIO = { eventId: "lead:11111111-2222-3333-4444-555555555555", fbp: "fb.1.1700000000000.1234567890", utm_source: "facebook", url: "https://site.com/aula-experimental" };
const ORIGEM = { ip: "189.6.20.128", userAgent: "Mozilla/5.0" };

describe("pixelPublico", () => {
  it("devolve só o ID do pixel (nunca o token); sem conexão ou id inválido = nulo", async () => {
    expect(await pixelPublico(mem({ trafego_conexoes: [conexao()] }))).toBe("1234567890123456");
    expect(await pixelPublico(mem({ trafego_conexoes: [] }))).toBeNull();
    expect(await pixelPublico(mem({ trafego_conexoes: [conexao({ pixel_id: "abc" })] }))).toBeNull();
  });
});

describe("Lead (aula experimental)", () => {
  it("manda o evento com o id do navegador, token no cabeçalho, dado com hash, e grava a origem", async () => {
    const bd: Tabelas = { trafego_conexoes: [conexao({ pixel_id: "1234567890123456", codigo_de_teste: "TEST123" })], rastreio_atribuicoes: [] };
    const f = ok();
    await enviarLeadSemFalhar(mem(bd), { experimentalId: "ex1", nome: "Ana Paula Reis", telefone: "(61) 98888-0000", email: "ana@exemplo.com", rastreio: RASTREIO, origem: ORIGEM }, deps(f as never));

    expect(f).toHaveBeenCalledTimes(1);
    const [url, init] = f.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toMatch(/graph\.facebook\.com\/v[\d.]+\/1234567890123456\/events$/);
    expect((init.headers as Record<string, string>)["Authorization"]).toBe(`Bearer ${TOKEN}`);
    const corpo = JSON.parse(String(init.body));
    expect(corpo.test_event_code).toBe("TEST123");
    expect(corpo.data[0]).toMatchObject({ event_name: "Lead", event_id: RASTREIO.eventId, event_time: Math.floor(AGORA.getTime() / 1000) });
    expect(corpo.data[0].user_data.em[0]).toMatch(/^[a-f0-9]{64}$/);
    expect(String(init.body)).not.toMatch(/ana@exemplo|98888/); // dado pessoal só com hash
    expect(String(init.body)).not.toContain(TOKEN); // e o token nunca vai no corpo

    expect(bd["rastreio_atribuicoes"]![0]).toMatchObject({ experimental_id: "ex1", fbp: RASTREIO.fbp, utm_source: "facebook", ip: "189.6.20.128" });
    expect(bd["rastreio_atribuicoes"]![0]!["evento_lead_em"]).toBe(AGORA.toISOString());
  });

  it("rastreio hostil não quebra nada (vira 'sem dado') e o id cai no determinístico", async () => {
    const bd: Tabelas = { trafego_conexoes: [conexao()], rastreio_atribuicoes: [] };
    const f = ok();
    await enviarLeadSemFalhar(mem(bd), { experimentalId: "ex2", nome: "Zé Silva", telefone: "61988880000", rastreio: { eventId: "<x>", fbp: "lixo" }, origem: ORIGEM }, deps(f as never));
    const corpo = JSON.parse(String((f.mock.calls[0] as unknown as [string, RequestInit])[1].body));
    expect(corpo.data[0].event_id).toBe("lead:ex2");
    expect(corpo.data[0].user_data).not.toHaveProperty("fbp");
  });

  it("sem pixel configurado não chama o Meta e não falha", async () => {
    const f = ok();
    await expect(enviarLeadSemFalhar(mem({ trafego_conexoes: [], rastreio_atribuicoes: [] }), { experimentalId: "ex3", nome: "A B", telefone: "61988880000", rastreio: {}, origem: ORIGEM }, deps(f as never))).resolves.toBeUndefined();
    expect(f).not.toHaveBeenCalled();
  });

  it("o Meta recusando, a rede caindo ou o banco quebrando NUNCA lançam (e o token não vaza no log)", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const recusa = vi.fn(async () => new Response(JSON.stringify({ error: { message: `token ${TOKEN} inválido` } }), { status: 400 }));
    const bd = (): Tabelas => ({ trafego_conexoes: [conexao()], rastreio_atribuicoes: [] });
    const args = { experimentalId: "ex4", nome: "A B", telefone: "61988880000", rastreio: {}, origem: ORIGEM };
    await expect(enviarLeadSemFalhar(mem(bd()), args, deps(recusa as never))).resolves.toBeUndefined();
    await expect(enviarLeadSemFalhar(mem(bd()), { ...args, experimentalId: "ex5" }, deps((async () => { throw new Error("rede"); }) as never))).resolves.toBeUndefined();
    await expect(enviarLeadSemFalhar({ from: () => { throw new Error("boom"); } } as never, args, deps(ok() as never))).resolves.toBeUndefined();
    expect(log.mock.calls.flat().join(" ")).not.toContain(TOKEN);
    log.mockRestore();
  });
});

describe("InitiateCheckout (matrícula)", () => {
  it("guarda a origem da matrícula e manda o valor em BRL; reenviar o formulário não duplica a origem", async () => {
    const bd: Tabelas = { trafego_conexoes: [conexao()], rastreio_atribuicoes: [] };
    const f = ok();
    const a = { enrollmentId: "en1", studentId: "s1", nome: "Maria Souza", telefone: "61988880000", email: "m@x.com", valor: 129.9, rastreio: { ...RASTREIO, eventId: "initiatecheckout:aaaaaaaa-bbbb" }, origem: ORIGEM };
    await enviarCheckoutSemFalhar(mem(bd), a, deps(f as never));
    await enviarCheckoutSemFalhar(mem(bd), a, deps(f as never));
    expect(bd["rastreio_atribuicoes"]).toHaveLength(1);
    const corpo = JSON.parse(String((f.mock.calls[0] as unknown as [string, RequestInit])[1].body));
    expect(corpo.data[0]).toMatchObject({ event_name: "InitiateCheckout", event_id: "initiatecheckout:aaaaaaaa-bbbb" });
    expect(corpo.data[0].custom_data).toMatchObject({ value: 129.9, currency: "BRL" });
  });
});

describe("Purchase (1ª mensalidade paga)", () => {
  const cenario = (sobre: Partial<Tabelas> = {}): Tabelas => ({
    trafego_conexoes: [conexao()],
    charges: [{ id: "c1", student_id: "s1", enrollment_id: "en1", product_id: null, amount: 149.9, description: "Mensalidade 12/2026" }],
    students: [{ id: "s1", full_name: "Maria Souza", email: "m@x.com", phone: "61988880000", guardian_students: [] }],
    rastreio_atribuicoes: [{ id: "r1", enrollment_id: "en1", fbp: "fb.1.1700000000000.1234567890", fbc: null, pagina: "https://site.com/matricula", ip: "1.2.3.4", user_agent: "UA", evento_compra_em: null }],
    ...sobre,
  });

  it("envia UMA vez por matrícula, com o valor pago; o reenvio do webhook não duplica", async () => {
    const bd = cenario();
    const f = ok();
    await enviarCompraSemFalhar(mem(bd), "c1", TAXA, deps(f as never));
    await enviarCompraSemFalhar(mem(bd), "c1", TAXA, deps(f as never));
    expect(f).toHaveBeenCalledTimes(1);
    const corpo = JSON.parse(String((f.mock.calls[0] as unknown as [string, RequestInit])[1].body));
    expect(corpo.data[0]).toMatchObject({ event_name: "Purchase", event_id: "purchase:en1", event_source_url: "https://site.com/matricula" });
    expect(corpo.data[0].custom_data).toMatchObject({ value: 149.9, currency: "BRL" });
    expect(bd["rastreio_atribuicoes"]![0]!["evento_compra_em"]).toBe(AGORA.toISOString());
  });

  it("não conta a taxa de matrícula sozinha, nem produto, nem matrícula sem origem de anúncio", async () => {
    const f = ok();
    await enviarCompraSemFalhar(mem(cenario({ charges: [{ id: "c1", student_id: "s1", enrollment_id: "en1", product_id: null, amount: 80, description: `${TAXA} — Progressive` }] })), "c1", TAXA, deps(f as never));
    await enviarCompraSemFalhar(mem(cenario({ charges: [{ id: "c1", student_id: "s1", enrollment_id: "en1", product_id: "p1", amount: 50, description: "Camiseta" }] })), "c1", TAXA, deps(f as never));
    await enviarCompraSemFalhar(mem(cenario({ rastreio_atribuicoes: [] })), "c1", TAXA, deps(f as never));
    expect(f).not.toHaveBeenCalled();
  });

  it("se o Meta falha, devolve a reserva para o próximo aviso do Asaas tentar de novo", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const bd = cenario();
    const cai = vi.fn(async () => new Response("{}", { status: 500 }));
    await enviarCompraSemFalhar(mem(bd), "c1", TAXA, deps(cai as never));
    expect(bd["rastreio_atribuicoes"]![0]!["evento_compra_em"]).toBeNull();
    const f = ok();
    await enviarCompraSemFalhar(mem(bd), "c1", TAXA, deps(f as never));
    expect(f).toHaveBeenCalledTimes(1);
    log.mockRestore();
  });

  it("sem pixel configurado também devolve a reserva (quem pagar antes de ligar o pixel não se perde)", async () => {
    const bd = cenario({ trafego_conexoes: [] });
    await enviarCompraSemFalhar(mem(bd), "c1", TAXA, deps(ok() as never));
    expect(bd["rastreio_atribuicoes"]![0]!["evento_compra_em"]).toBeNull();
  });

  it("usa o contato do responsável quando o aluno não tem e-mail nem telefone", async () => {
    const bd = cenario({ students: [{ id: "s1", full_name: "Pedrinho Souza", email: null, phone: null, guardian_students: [{ guardians: { full_name: "Maria Souza", email: "mae@x.com", phone: "61977776666" } }] }] });
    const f = ok();
    await enviarCompraSemFalhar(mem(bd), "c1", TAXA, deps(f as never));
    const corpo = JSON.parse(String((f.mock.calls[0] as unknown as [string, RequestInit])[1].body));
    expect(corpo.data[0].user_data.em).toHaveLength(1);
    expect(corpo.data[0].user_data.ph).toHaveLength(1);
  });
});
