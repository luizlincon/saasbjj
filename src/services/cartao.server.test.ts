import { describe, it, expect, vi, afterEach } from "vitest";
import { fakeSupabase } from "@/test/fake-supabase";
import { trocarCartaoDaMatricula, mudarParaPix, listarFormasDoPagador, FormaPagamentoError } from "./forma-pagamento.server";
import { CartaoRecusadoError } from "./cartao.server";
import type { CartaoPronto } from "@/lib/cartao";

const CARTAO: CartaoPronto = { holderName: "Maria Silva", number: "4111111111111111", expiryMonth: "12", expiryYear: "2030", ccv: "123", postalCode: "01310100", addressNumber: "100" };

function montar(opts: { dono?: string; papel?: boolean; metodo?: string; cartaoAntigo?: string | null; tokenizar?: "ok" | "falha"; semEmail?: boolean; pixAuto?: string | null; abertas?: unknown[]; pagarComToken?: "ok" | "recusa" }) {
  const matricula = {
    id: "m1",
    status: "ativa",
    monthly_amount: 100,
    payment_method: opts.metodo ?? "cartao_credito",
    cartao_id: opts.cartaoAntigo === undefined ? "k_antigo" : opts.cartaoAntigo,
    pix_automatic_authorization_id: opts.pixAuto ?? null,
    payer_guardian_id: "g1",
    students: { full_name: "Pedro", cpf: "11111111111", email: null, phone: null, user_id: null },
    guardians: { full_name: "Maria Silva", cpf: "529.982.247-25", email: opts.semEmail ? null : "maria@x.com", phone: "(11) 99999-0000", user_id: opts.dono ?? "u_maria" },
    cartoes_salvos: null,
  };
  const { cliente, chamadas } = fakeSupabase({
    enrollments: (m) => (m.includes("update") ? {} : { data: matricula }),
    user_roles: { data: opts.papel ? { role: "admin" } : null },
    cartoes_salvos: (m) => (m.includes("insert") ? { data: { id: "k_novo" } } : {}),
    charges: (m) => (m.includes("update") ? {} : { data: opts.abertas ?? [] }),
  });
  const tokenizarCartao = vi.fn(async (_d: unknown) => {
    if (opts.tokenizar === "falha") throw new Error('Asaas API error: 400 {"errors":[{"code":"invalid_creditCard","description":"Cartão ' + CARTAO.number + ' inválido"}]}');
    return { token: "tok_novo", brand: "visa", last4: "1111" };
  });
  const asaas = {
    getOrCreateCustomer: vi.fn(async () => ({ id: "cus_1" })),
    tokenizarCartao,
    cancelPixAutomaticAuthorization: vi.fn(async () => ({})),
    pagarComToken: vi.fn(async () => {
      if (opts.pagarComToken === "recusa") throw new Error('Asaas API error: 400 {"errors":[{"code":"invalid_action","description":"Transação não autorizada: saldo insuficiente."}]}');
      return { id: "pay_1", status: "CONFIRMED" };
    }),
    updatePayment: vi.fn(async () => ({})),
    getPixQrCode: vi.fn(async () => ({ encodedImage: "QR", payload: "COPIA" })),
  };
  return { cliente, chamadas, asaas, tokenizarCartao };
}

const rodar = (m: ReturnType<typeof montar>, userId = "u_maria", extra: { cobrarEmAberto?: boolean; aoPagar?: (id: string) => Promise<void> } = {}) =>
  trocarCartaoDaMatricula(m.cliente, { userId, matriculaId: "m1", cartao: CARTAO, remoteIp: "200.1.2.3", asaas: m.asaas as never, ...extra });

const updates = (m: ReturnType<typeof montar>, tabela: string) => m.chamadas.filter((c) => c.tabela === tabela && c.metodo === "update").map((c) => c.args[0]);

afterEach(() => vi.restoreAllMocks());

describe("trocar / cadastrar cartão", () => {
  it("o responsável troca: tokeniza, liga à matrícula como cartão e desativa o antigo", async () => {
    const m = montar({});
    const r = await rodar(m);
    expect(r).toMatchObject({ brand: "visa", last4: "1111", cobradas: [] });
    expect(m.tokenizarCartao.mock.calls[0]![0]).toMatchObject({ customer: "cus_1", remoteIp: "200.1.2.3", creditCardHolderInfo: { cpfCnpj: "52998224725", email: "maria@x.com" } });
    expect(m.chamadas.find((c) => c.tabela === "cartoes_salvos" && c.metodo === "insert")?.args[0]).toMatchObject({ token: "tok_novo", status: "ativo", remote_ip: "200.1.2.3" });
    expect(JSON.stringify(m.chamadas)).not.toContain(CARTAO.number); // o número nunca é gravado
    expect(updates(m, "enrollments")).toContainEqual({ cartao_id: "k_novo", payment_method: "cartao_credito" });
    expect(updates(m, "cartoes_salvos")).toContainEqual({ status: "removido", motivo_recusa: null });
  });

  it("do PIX para o cartão: a matrícula passa a cartão", async () => {
    const m = montar({ metodo: "pix", cartaoAntigo: null });
    await rodar(m);
    expect(updates(m, "enrollments")).toContainEqual({ cartao_id: "k_novo", payment_method: "cartao_credito" });
  });

  it("vindo do PIX Automático: cancela o débito do banco antes de o cartão assumir", async () => {
    const m = montar({ metodo: "pix", cartaoAntigo: null, pixAuto: "pixauto_1" });
    await rodar(m);
    expect(m.asaas.cancelPixAutomaticAuthorization).toHaveBeenCalledWith("pixauto_1");
    expect(updates(m, "enrollments")).toContainEqual({ pix_automatic_authorization_id: null, pix_automatic_status: null });
  });

  it("a administração também pode trocar", async () => {
    await expect(rodar(montar({ dono: "outra_pessoa", papel: true }))).resolves.toMatchObject({ last4: "1111" });
  });

  it("quem não é o pagador nem administração recebe 'não encontrada' e nada é tokenizado", async () => {
    const m = montar({});
    await expect(rodar(m, "u_estranho")).rejects.toThrow(FormaPagamentoError);
    await expect(rodar(m, "u_estranho")).rejects.toThrow("Matrícula não encontrada.");
    expect(m.tokenizarCartao).not.toHaveBeenCalled();
  });

  it("pagador sem e-mail: pede o cadastro completo antes de falar com o Asaas", async () => {
    const m = montar({ semEmail: true });
    await expect(rodar(m)).rejects.toThrow("CPF e e-mail");
    expect(m.tokenizarCartao).not.toHaveBeenCalled();
  });

  it("Asaas sem permissão de cartão (403): mensagem neutra, sem culpar o cartão nem repetir o texto do Asaas", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const m = montar({});
    m.tokenizarCartao.mockRejectedValueOnce(new Error('Asaas API error: 403 {"errors":[{"code":"forbidden","description":"Você não possui permissão. Fale com seu gerente de contas."}]}'));
    const erro = await rodar(m).catch((e) => e);
    expect(erro).toBeInstanceOf(CartaoRecusadoError);
    expect(erro.message).toBe("Pagamento por cartão indisponível no momento. Escolha PIX ou fale com a recepção.");
  });

  it("falha na tokenização: mostra o MOTIVO do Asaas sem o número, nada gravado e nada no log", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const m = montar({ tokenizar: "falha" });
    const erro = await rodar(m).catch((e) => e);
    expect(erro).toBeInstanceOf(CartaoRecusadoError);
    expect(erro.message).toContain("Cartão não aceito");
    expect(erro.message).not.toContain(CARTAO.number);
    expect(m.chamadas.some((c) => c.tabela === "cartoes_salvos" && c.metodo === "insert")).toBe(false);
    expect(m.chamadas.some((c) => c.tabela === "enrollments" && c.metodo === "update")).toBe(false);
    expect(JSON.stringify(log.mock.calls)).not.toContain(CARTAO.number);
  });
});

describe("pagar a mensalidade em aberto no cartão novo", () => {
  const ABERTA = { id: "c1", amount: 100, due_date: "2026-11-10", asaas_payment_id: "pay_aberta", payment_method: "cartao_credito", pix_qr_code: null };

  it("aprovado: paga a cobrança em aberto e dá baixa", async () => {
    const m = montar({ abertas: [ABERTA] });
    const baixas: string[] = [];
    const r = await rodar(m, "u_maria", { cobrarEmAberto: true, aoPagar: async (id) => void baixas.push(id) });
    expect(m.asaas.pagarComToken).toHaveBeenCalledWith("pay_aberta", { creditCardToken: "tok_novo", remoteIp: "200.1.2.3" });
    expect(r.cobradas).toEqual([{ chargeId: "c1", ok: true }]);
    expect(baixas).toEqual(["c1"]);
  });

  it("recusado (ex.: sem saldo): devolve o motivo do Asaas, marca o cartão como recusado e a cobrança segue em aberto", async () => {
    const m = montar({ abertas: [ABERTA], pagarComToken: "recusa" });
    const baixas: string[] = [];
    const r = await rodar(m, "u_maria", { cobrarEmAberto: true, aoPagar: async (id) => void baixas.push(id) });
    expect(r.cobradas).toEqual([{ chargeId: "c1", ok: false, motivo: "Transação não autorizada: saldo insuficiente. (invalid_action)" }]);
    expect(updates(m, "cartoes_salvos")).toContainEqual({ status: "recusado", motivo_recusa: "Transação não autorizada: saldo insuficiente. (invalid_action)" });
    expect(baixas).toEqual([]);
  });

  it("sem pedir (cobrarEmAberto falso): NÃO cobra nada agora", async () => {
    const m = montar({ abertas: [ABERTA] });
    await rodar(m);
    expect(m.asaas.pagarComToken).not.toHaveBeenCalled();
  });
});

describe("mudar para PIX", () => {
  const ABERTA = { id: "c1", amount: 100, due_date: "2026-11-10", asaas_payment_id: "pay_aberta", payment_method: "cartao_credito", pix_qr_code: null };

  it("passa a matrícula para PIX, desativa o cartão e dá QR Code às cobranças em aberto", async () => {
    const m = montar({ abertas: [ABERTA] });
    const r = await mudarParaPix(m.cliente, { userId: "u_maria", matriculaId: "m1", asaas: m.asaas as never });
    expect(r.atualizadas).toBe(1);
    expect(updates(m, "enrollments")).toContainEqual({ payment_method: "pix", cartao_id: null });
    expect(updates(m, "cartoes_salvos")).toContainEqual({ status: "removido", motivo_recusa: null });
    expect(m.asaas.updatePayment).toHaveBeenCalledWith("pay_aberta", { billingType: "PIX" });
    expect(updates(m, "charges")).toContainEqual({ payment_method: "pix", pix_qr_code: "QR", pix_copy_paste: "COPIA" });
  });

  it("falha do Asaas numa cobrança não desfaz a mudança", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const m = montar({ abertas: [ABERTA] });
    m.asaas.updatePayment.mockRejectedValueOnce(new Error("Asaas API error: 500"));
    const r = await mudarParaPix(m.cliente, { userId: "u_maria", matriculaId: "m1", asaas: m.asaas as never });
    expect(r.atualizadas).toBe(0);
    expect(updates(m, "enrollments")).toContainEqual({ payment_method: "pix", cartao_id: null });
  });

  it("estranho não consegue; matrícula que já é PIX é recusada", async () => {
    const a = montar({});
    await expect(mudarParaPix(a.cliente, { userId: "u_estranho", matriculaId: "m1", asaas: a.asaas as never })).rejects.toThrow("Matrícula não encontrada.");
    expect(updates(a, "enrollments")).toEqual([]);
    const b = montar({ metodo: "pix" });
    await expect(mudarParaPix(b.cliente, { userId: "u_maria", matriculaId: "m1", asaas: b.asaas as never })).rejects.toThrow("já é paga por PIX");
  });
});

describe("listar formas de pagamento", () => {
  it("só procura matrículas em que a pessoa é a pagadora (responsável ou aluno que paga por si)", async () => {
    const { cliente, chamadas } = fakeSupabase({
      guardians: { data: [{ id: "g1" }] },
      students: { data: [{ id: "s9" }] },
      enrollments: { data: [{ id: "m1", status: "ativa", payment_method: "cartao_credito", monthly_amount: 100, pix_automatic_status: null, payer_guardian_id: "g1", students: { full_name: "Pedro" }, cartoes_salvos: { brand: "visa", last4: "1111", status: "recusado", motivo_recusa: "Saldo insuficiente" } }] },
      charges: { data: [{ id: "c1", amount: 100 }] },
    });
    const r = await listarFormasDoPagador(cliente, "u_maria");
    const filtros = chamadas.filter((c) => c.tabela === "enrollments" && (c.metodo === "in" || c.metodo === "is")).map((c) => `${c.metodo}:${c.args[0]}`);
    expect(filtros).toContain("in:payer_guardian_id");
    expect(filtros).toContain("is:payer_guardian_id");
    expect(r).toHaveLength(1); // a mesma matrícula achada pelas duas buscas aparece uma vez
    expect(r[0]).toMatchObject({ forma: "cartao", cartao: { last4: "1111", status: "recusado", motivo: "Saldo insuficiente" }, emAberto: { quantidade: 1, total: 100 } });
    expect(JSON.stringify(r)).not.toMatch(/token|remote_ip/);
  });

  it("quem não é responsável nem aluno recebe lista vazia", async () => {
    const { cliente } = fakeSupabase({ guardians: { data: [] }, students: { data: [] }, enrollments: { data: [{ id: "x" }] } });
    expect(await listarFormasDoPagador(cliente, "u_estranho")).toEqual([]);
  });
});
