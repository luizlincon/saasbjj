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
    for (const m of ["update", "upsert", "insert"]) q[m] = (dados: unknown) => (gravacoes.push({ tabela: t, op: m, dados }), q);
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
    expect(gravacoes.find((g) => g.tabela === "academias")).toMatchObject({ op: "update", dados: { status: "ativa", inadimplente_desde: null } });
  });
  it("atraso marca inadimplente com a data", async () => {
    const { admin, gravacoes } = banco({ academias: { status: "ativa" } });
    await aplicarEventoDeCobranca({ event: "PAYMENT_OVERDUE", payment: { externalReference: `saas:${ID}` } }, admin, new Date("2026-12-20T00:00:00Z"));
    expect(gravacoes.find((g) => g.tabela === "academias")?.dados).toMatchObject({ status: "inadimplente", inadimplente_desde: "2026-12-20T00:00:00.000Z" });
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
    expect(gravacoes.filter((g) => g.tabela === "academias")).toHaveLength(0);
  });
  it("cancelamento da assinatura antiga (plano grátis / troca) não cancela a academia", async () => {
    const { admin, gravacoes } = banco({ academia_assinaturas: { asaas_subscription_id: null }, academias: { status: "ativa" } });
    const r = await aplicarEventoDeCobranca({ event: "SUBSCRIPTION_DELETED", subscription: { id: "sub_velha", externalReference: `saas:${ID}` } }, admin);
    expect(r).toEqual({ tratado: false });
    expect(gravacoes.filter((g) => g.tabela === "academias")).toHaveLength(0);
  });
  it("cancelamento da assinatura atual continua cancelando", async () => {
    const { admin } = banco({ academia_assinaturas: { asaas_subscription_id: "sub_1" }, academias: { status: "ativa" } });
    const r = await aplicarEventoDeCobranca({ event: "SUBSCRIPTION_DELETED", subscription: { id: "sub_1", externalReference: `saas:${ID}` } }, admin);
    expect(r).toMatchObject({ tratado: true, para: "cancelada" });
  });
  it("pagamento guarda a fatura paga para proteger de atraso repetido", async () => {
    const { admin, gravacoes } = banco({ academia_assinaturas: { asaas_subscription_id: "sub_1", ultimo_pagamento_id: null }, academias: { status: "inadimplente" } });
    await aplicarEventoDeCobranca({ event: "PAYMENT_RECEIVED", payment: { id: "pay_9", subscription: "sub_1", externalReference: `saas:${ID}` } }, admin);
    expect(gravacoes.filter((g) => g.tabela === "academia_assinaturas").at(-1)?.dados).toMatchObject({ ultimo_pagamento_id: "pay_9" });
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
    expect(gravacoes.filter((g) => g.tabela === "academia_assinaturas").at(-1)?.dados).toMatchObject({ plano_codigo: "pro", asaas_subscription_id: "sub_1", intencao_plano_codigo: null });
    // intenção gravada ANTES de criar no Asaas
    expect(gravacoes.find((g) => g.tabela === "academia_assinaturas")?.dados).toMatchObject({ intencao_plano_codigo: "pro" });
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

describe("P0 dinheiro", () => {
  const plano = { codigo: "pro", nome: "Pro", preco_centavos: 19900, limite_alunos: 50, ativo: true };
  const pagador = { nome: "Dono", email: "d@x.com", cpfCnpj: "12345678909" };
  const asaas = () => ({
    criarCliente: vi.fn().mockResolvedValue({ id: "cus_1" }),
    criarAssinatura: vi.fn().mockResolvedValue({ id: "sub_1" }),
    atualizarAssinatura: vi.fn().mockResolvedValue({ id: "sub_1" }),
    cancelarAssinatura: vi.fn().mockResolvedValue({}),
    faturas: vi.fn().mockResolvedValue([{ id: "pay_1", invoiceUrl: "https://asaas.test/i/1" }]),
    assinaturasPorReferencia: vi.fn().mockResolvedValue([]),
    clientesPorReferencia: vi.fn().mockResolvedValue([]),
  });

  it("pagamento de assinatura antiga NÃO reativa (replay)", async () => {
    const { admin, gravacoes } = banco({ academia_assinaturas: { asaas_subscription_id: null, plano_codigo: "inicial" }, academias: { status: "suspensa" } });
    const r = await aplicarEventoDeCobranca({ event: "PAYMENT_RECEIVED", payment: { id: "pay_velho", subscription: "sub_velha", externalReference: `saas:${ID}` } }, admin);
    expect(r).toEqual({ tratado: false });
    expect(gravacoes.filter((g) => g.tabela === "academias")).toHaveLength(0);
  });

  it("atraso de fatura antiga não rebaixa quem está em dia", async () => {
    const { admin } = banco({ academia_assinaturas: { asaas_subscription_id: "sub_1", ultimo_pagamento_id: "pay_9", ultimo_pagamento_em: "2026-12-10" }, academias: { status: "ativa" } });
    const r = await aplicarEventoDeCobranca({ event: "PAYMENT_OVERDUE", payment: { id: "pay_8", subscription: "sub_1", dueDate: "2026-11-10", externalReference: `saas:${ID}` } }, admin);
    expect(r).toEqual({ tratado: false });
  });

  it("A1: valor divergente e reconsulta PENDING lançam p/ retry (não selam processado)", async () => {
    const tabelas = { academia_assinaturas: { asaas_subscription_id: "sub_1", plano_codigo: "pro" }, saas_planos: plano, academias: { status: "suspensa" } };
    const { admin, gravacoes } = banco(tabelas);
    await expect(aplicarEventoDeCobranca({ event: "PAYMENT_RECEIVED", payment: { id: "pay_1", subscription: "sub_1", value: 1, externalReference: `saas:${ID}` } }, admin)).rejects.toThrow(/reprocessar/);
    expect(gravacoes.filter((g) => g.tabela === "saas_eventos_cobranca").at(-1)?.dados).toMatchObject({ status: "falhou" });
    expect(gravacoes.filter((g) => g.tabela === "academias")).toHaveLength(0);
    const { admin: admin2 } = banco(tabelas);
    await expect(aplicarEventoDeCobranca(
      { event: "PAYMENT_RECEIVED", payment: { id: "pay_1", subscription: "sub_1", value: 199, externalReference: `saas:${ID}` } },
      admin2, new Date(), { buscarPagamento: async () => ({ status: "PENDING", value: 199, subscription: "sub_1" }) },
    )).rejects.toThrow(/reprocessar/);
  });

  it("A1: reconsulta terminal (REFUNDED) é obsoleto comprovado e sela sem ativar", async () => {
    const tabelas = { academia_assinaturas: { asaas_subscription_id: "sub_1", plano_codigo: "pro" }, saas_planos: plano, academias: { status: "suspensa" } };
    const { admin, gravacoes } = banco(tabelas);
    const r = await aplicarEventoDeCobranca(
      { event: "PAYMENT_RECEIVED", payment: { id: "pay_1", subscription: "sub_1", value: 199, externalReference: `saas:${ID}` } },
      admin, new Date(), { buscarPagamento: async () => ({ status: "REFUNDED", value: 199, subscription: "sub_1" }) },
    );
    expect(r).toEqual({ tratado: false });
    expect(gravacoes.filter((g) => g.tabela === "saas_eventos_cobranca").at(-1)?.dados).toMatchObject({ status: "processado" });
  });

  it("A1: assinatura nova com intenção em curso (corrida) pede retry; antiga substituída sela", async () => {
    const corrida = banco({ academia_assinaturas: { asaas_subscription_id: null, plano_codigo: null, intencao_plano_codigo: "ilimitado" }, academias: { status: "trial" } });
    await expect(aplicarEventoDeCobranca({ event: "PAYMENT_RECEIVED", payment: { id: "pay_1", subscription: "sub_nova", externalReference: `saas:${ID}` } }, corrida.admin)).rejects.toThrow(/reprocessar/);
    const semLinha = banco({ academia_assinaturas: null, academias: { status: "trial" } });
    await expect(aplicarEventoDeCobranca({ event: "PAYMENT_OVERDUE", payment: { id: "pay_1", subscription: "sub_nova", externalReference: `saas:${ID}` } }, semLinha.admin)).rejects.toThrow(/reprocessar/);
    const antiga = banco({ academia_assinaturas: { asaas_subscription_id: "sub_atual", plano_codigo: "pro" }, academias: { status: "ativa" } });
    expect(await aplicarEventoDeCobranca({ event: "PAYMENT_OVERDUE", payment: { id: "pay_velho", subscription: "sub_velha", externalReference: `saas:${ID}` } }, antiga.admin)).toEqual({ tratado: false });
  });

  it("A2: intenção sem linha prévia não concede o plano novo (trial assinar Ilimitado)", async () => {
    const ilimitado = { codigo: "ilimitado", nome: "Ilimitado", preco_centavos: 4999, limite_alunos: null, ativo: true };
    const { admin, gravacoes } = banco({ saas_planos: ilimitado, academias: { id: ID, nome: "X", status: "trial", trial_ate: null }, academia_assinaturas: null });
    await assinarPlano(ID, "ilimitado", pagador, admin, asaas() as never);
    const intencao = gravacoes.find((g) => g.tabela === "academia_assinaturas")?.dados as Record<string, unknown>;
    expect(intencao).toMatchObject({ plano_codigo: null, intencao_plano_codigo: "ilimitado" });
    expect(gravacoes.filter((g) => g.tabela === "academia_assinaturas").at(-1)?.dados).toMatchObject({ plano_codigo: "ilimitado", intencao_plano_codigo: null });
  });

  it("grátis não regulariza suspensa", async () => {
    const gratis = { codigo: "inicial", nome: "Inicial", preco_centavos: 0, limite_alunos: 10, ativo: true };
    const { admin } = banco({ saas_planos: gratis, academias: { id: ID, nome: "X", status: "suspensa", trial_ate: null }, academia_assinaturas: { asaas_customer_id: "cus_1", asaas_subscription_id: "sub_1" }, __alunos: 4 });
    await expect(assinarPlano(ID, "inicial", pagador, admin, asaas() as never)).rejects.toThrow(/Regularize/);
  });

  it("cancelada que reassina continua cancelada até pagar", async () => {
    const { admin, gravacoes } = banco({ saas_planos: plano, academias: { id: ID, nome: "X", status: "cancelada", trial_ate: null }, academia_assinaturas: { plano_codigo: "pro", asaas_customer_id: "cus_1", asaas_subscription_id: "sub_velha" } });
    const a = asaas();
    await assinarPlano(ID, "pro", pagador, admin, a as never);
    expect(a.criarAssinatura).toHaveBeenCalled();
    expect(gravacoes.filter((g) => g.tabela === "academias")).toHaveLength(0);
  });

  it("retry reconcilia assinatura órfã pela referência em vez de criar outra", async () => {
    const { admin } = banco({ saas_planos: plano, academias: { id: ID, nome: "X", status: "trial", trial_ate: null }, academia_assinaturas: { plano_codigo: "pro", asaas_customer_id: null, asaas_subscription_id: null, intencao_plano_codigo: "pro" } });
    const a = asaas();
    a.assinaturasPorReferencia.mockResolvedValue([{ id: "sub_orfa", status: "ACTIVE", customer: "cus_orfao" }]);
    await assinarPlano(ID, "pro", pagador, admin, a as never);
    expect(a.criarAssinatura).not.toHaveBeenCalled();
    expect(a.criarCliente).not.toHaveBeenCalled();
    expect(a.atualizarAssinatura).toHaveBeenCalledWith("sub_orfa", expect.objectContaining({ value: 199 }));
  });
});
