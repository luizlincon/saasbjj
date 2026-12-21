import { describe, expect, it, vi } from "vitest";
import { aplicarEventoDeCobranca, assinarPlano, suspenderInadimplentes } from "./saas-cobranca.server";
import { limparCacheDeCobranca } from "./saas-assinatura.server";

const ID = "aaaaaaaa-0000-0000-0000-000000000001";

/** Cliente falso: respostas por tabela e registro dos update/upsert. */
function banco(tabelas: Record<string, unknown>) {
  const gravacoes: { tabela: string; op: string; dados: unknown }[] = [];
  const from = (t: string) => {
    const q: Record<string, unknown> = {};
    const resposta = () => ({ data: tabelas[t] ?? null, error: null, count: t === "students" ? ((tabelas["__alunos"] as number | undefined) ?? 0) : null });
    for (const m of ["select", "eq", "in", "order"]) q[m] = () => q;
    for (const m of ["update", "upsert"]) q[m] = (dados: unknown) => (gravacoes.push({ tabela: t, op: m, dados }), q);
    q["maybeSingle"] = () => Promise.resolve(resposta());
    q["then"] = (res: (v: unknown) => unknown) => Promise.resolve(resposta()).then(res);
    return q;
  };
  return { admin: { from } as never, gravacoes };
}

describe("aplicarEventoDeCobranca", () => {
  it("pagamento ativa a academia e zera a inadimplência", async () => {
    const { admin, gravacoes } = banco({ academias: { status: "suspensa" } });
    const r = await aplicarEventoDeCobranca({ event: "PAYMENT_RECEIVED", payment: { externalReference: `saas:${ID}` } }, admin);
    expect(r).toMatchObject({ tratado: true, academiaId: ID, de: "suspensa", para: "ativa" });
    expect(gravacoes[0]).toMatchObject({ tabela: "academias", op: "update", dados: { status: "ativa", inadimplente_desde: null } });
  });
  it("atraso marca inadimplente com a data", async () => {
    const { admin, gravacoes } = banco({ academias: { status: "ativa" } });
    await aplicarEventoDeCobranca({ event: "PAYMENT_OVERDUE", payment: { externalReference: `saas:${ID}` } }, admin, new Date("2026-12-20T00:00:00Z"));
    expect(gravacoes[0]?.dados).toMatchObject({ status: "inadimplente", inadimplente_desde: "2026-12-20T00:00:00.000Z" });
  });
  it("acha a academia pelo id da assinatura quando falta a referência", async () => {
    const { admin } = banco({ academia_assinaturas: { academia_id: ID, asaas_subscription_id: "sub_1" }, academias: { status: "ativa" } });
    const r = await aplicarEventoDeCobranca({ event: "PAYMENT_OVERDUE", payment: { subscription: "sub_1" } }, admin);
    expect(r).toMatchObject({ tratado: true, academiaId: ID });
  });
  it("ignora evento de outro assunto e pagamento de outro projeto", async () => {
    const { admin, gravacoes } = banco({ academias: { status: "ativa" } });
    expect(await aplicarEventoDeCobranca({ event: "PAYMENT_CREATED", payment: { externalReference: `saas:${ID}` } }, admin)).toEqual({ tratado: false });
    expect(await aplicarEventoDeCobranca({ event: "PAYMENT_RECEIVED", payment: { externalReference: "loja:123" } }, admin)).toEqual({ tratado: false });
    expect(gravacoes).toHaveLength(0);
  });
});

describe("aplicarEventoDeCobranca: ordem e assinatura antiga", () => {
  it("atraso reenviado de uma fatura que já foi paga é ignorado", async () => {
    const { admin, gravacoes } = banco({ academia_assinaturas: { asaas_subscription_id: "sub_1", ultimo_pagamento_id: "pay_9" }, academias: { status: "ativa" } });
    const r = await aplicarEventoDeCobranca({ event: "PAYMENT_OVERDUE", payment: { id: "pay_9", subscription: "sub_1", externalReference: `saas:${ID}` } }, admin);
    expect(r).toEqual({ tratado: false });
    expect(gravacoes).toHaveLength(0);
  });
  it("cancelamento da assinatura antiga (plano grátis / troca) não cancela a academia", async () => {
    const { admin, gravacoes } = banco({ academia_assinaturas: { asaas_subscription_id: null }, academias: { status: "ativa" } });
    const r = await aplicarEventoDeCobranca({ event: "SUBSCRIPTION_DELETED", subscription: { id: "sub_velha", externalReference: `saas:${ID}` } }, admin);
    expect(r).toEqual({ tratado: false });
    expect(gravacoes).toHaveLength(0);
  });
  it("cancelamento da assinatura atual continua cancelando", async () => {
    const { admin } = banco({ academia_assinaturas: { asaas_subscription_id: "sub_1" }, academias: { status: "ativa" } });
    const r = await aplicarEventoDeCobranca({ event: "SUBSCRIPTION_DELETED", subscription: { id: "sub_1", externalReference: `saas:${ID}` } }, admin);
    expect(r).toMatchObject({ tratado: true, para: "cancelada" });
  });
  it("pagamento guarda a fatura paga para proteger de atraso repetido", async () => {
    const { admin, gravacoes } = banco({ academia_assinaturas: { asaas_subscription_id: "sub_1", ultimo_pagamento_id: null }, academias: { status: "inadimplente" } });
    await aplicarEventoDeCobranca({ event: "PAYMENT_RECEIVED", payment: { id: "pay_9", subscription: "sub_1", externalReference: `saas:${ID}` } }, admin);
    expect(gravacoes.find((g) => g.tabela === "academia_assinaturas")?.dados).toEqual({ ultimo_pagamento_id: "pay_9" });
  });
});

describe("suspenderInadimplentes", () => {
  it("suspende só quem passou da carência", async () => {
    const agora = new Date("2026-12-30T00:00:00Z");
    const { admin, gravacoes } = banco({ academias: [{ id: ID, inadimplente_desde: "2026-12-01T00:00:00Z" }, { id: "b", inadimplente_desde: "2026-12-29T00:00:00Z" }] });
    expect(await suspenderInadimplentes(admin, agora)).toEqual([ID]);
    expect(gravacoes).toHaveLength(1);
  });
});

describe("assinarPlano", () => {
  const plano = { codigo: "pro", nome: "Pro", preco_centavos: 19900, limite_alunos: 50, ativo: true };
  const academia = { id: ID, nome: "Gracie X", status: "trial", trial_ate: "2027-01-03T15:00:00Z" };
  const asaas = () => ({
    criarCliente: vi.fn().mockResolvedValue({ id: "cus_1" }),
    criarAssinatura: vi.fn().mockResolvedValue({ id: "sub_1" }),
    atualizarAssinatura: vi.fn().mockResolvedValue({ id: "sub_1" }),
    cancelarAssinatura: vi.fn(),
    faturas: vi.fn().mockResolvedValue([{ id: "pay_1", invoiceUrl: "https://asaas.test/i/1" }]),
  });
  const pagador = { nome: "Dono", email: "d@x.com", cpfCnpj: "12345678909" };

  it("cria cliente e assinatura com vencimento no fim do trial e devolve o link", async () => {
    limparCacheDeCobranca();
    const { admin, gravacoes } = banco({ saas_planos: plano, academias: academia, academia_assinaturas: null });
    const a = asaas();
    const r = await assinarPlano(ID, "pro", pagador, admin, a as never, new Date("2026-12-20T15:00:00Z"));
    expect(a.criarAssinatura).toHaveBeenCalledWith(expect.objectContaining({ customer: "cus_1", value: 199, nextDueDate: "2027-01-03", externalReference: `saas:${ID}` }));
    expect(r).toEqual({ planoCodigo: "pro", linkDaFatura: "https://asaas.test/i/1" });
    expect(gravacoes.find((g) => g.tabela === "academia_assinaturas")?.dados).toMatchObject({ plano_codigo: "pro", asaas_subscription_id: "sub_1" });
  });
  it("com assinatura existente só atualiza o valor (não cria outra)", async () => {
    const { admin } = banco({ saas_planos: plano, academias: academia, academia_assinaturas: { asaas_customer_id: "cus_1", asaas_subscription_id: "sub_1" } });
    const a = asaas();
    await assinarPlano(ID, "pro", pagador, admin, a as never);
    expect(a.atualizarAssinatura).toHaveBeenCalledWith("sub_1", expect.objectContaining({ value: 199 }));
    expect(a.criarAssinatura).not.toHaveBeenCalled();
  });
  it("plano grátis não cria nada no Asaas, cancela a assinatura paga e ativa a academia", async () => {
    const gratis = { codigo: "inicial", nome: "Inicial", preco_centavos: 0, limite_alunos: 10, ativo: true };
    const { admin, gravacoes } = banco({ saas_planos: gratis, academias: academia, academia_assinaturas: { asaas_customer_id: "cus_1", asaas_subscription_id: "sub_1" }, __alunos: 4 });
    const a = asaas();
    const r = await assinarPlano(ID, "inicial", { nome: "", email: "", cpfCnpj: "" }, admin, a as never);
    expect(r).toEqual({ planoCodigo: "inicial", linkDaFatura: null });
    expect(a.cancelarAssinatura).toHaveBeenCalledWith("sub_1");
    expect(a.criarCliente).not.toHaveBeenCalled();
    expect(a.criarAssinatura).not.toHaveBeenCalled();
    expect(gravacoes.find((g) => g.tabela === "academia_assinaturas")?.dados).toMatchObject({ plano_codigo: "inicial", asaas_subscription_id: null });
    expect(gravacoes.find((g) => g.tabela === "academias")?.dados).toMatchObject({ status: "ativa", inadimplente_desde: null });
  });
  it("recusa plano menor que o número de alunos da academia", async () => {
    const gratis = { codigo: "inicial", nome: "Inicial", preco_centavos: 0, limite_alunos: 10, ativo: true };
    const { admin, gravacoes } = banco({ saas_planos: gratis, academias: academia, academia_assinaturas: null, __alunos: 14 });
    await expect(assinarPlano(ID, "inicial", pagador, admin, asaas() as never)).rejects.toThrow("comporta até 10");
    expect(gravacoes).toHaveLength(0);
  });
  it("plano pago exige os dados de quem paga", async () => {
    const { admin } = banco({ saas_planos: plano, academias: academia, academia_assinaturas: null });
    const a = asaas();
    await expect(assinarPlano(ID, "pro", { nome: "", email: "", cpfCnpj: "" }, admin, a as never)).rejects.toThrow("Informe nome");
    expect(a.criarCliente).not.toHaveBeenCalled();
  });
  it("plano inexistente ou inativo é recusado antes de falar com o Asaas", async () => {
    const { admin } = banco({ saas_planos: { ...plano, ativo: false }, academias: academia });
    const a = asaas();
    await expect(assinarPlano(ID, "pro", pagador, admin, a as never)).rejects.toThrow("Plano não encontrado");
    expect(a.criarCliente).not.toHaveBeenCalled();
  });
});
