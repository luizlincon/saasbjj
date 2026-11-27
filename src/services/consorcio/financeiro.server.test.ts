import { describe, expect, it, vi } from "vitest";
import { fakeSupabase, gravou } from "@/test/fake-supabase";
import {
  baixarParcelaManual,
  cobrarParcela,
  cobrarParcelasDevidas,
  desistirDaCota,
  gerarParcelasDaCota,
  marcarVencidas,
  tratarEventoDoAsaas,
  type AsaasConsorcio,
  horaDoPagamento,
} from "./financeiro.server";

function asaasFalso(sobre: Partial<AsaasConsorcio> = {}) {
  const criadas: Record<string, unknown>[] = [];
  const api: AsaasConsorcio = {
    getOrCreateCustomer: vi.fn(async () => ({ id: "cus_1" })),
    createPayment: vi.fn(async (d) => {
      criadas.push(d as never);
      return { id: `pay_${criadas.length}0000`, invoiceUrl: "https://fatura", pixCopyPaste: "000201..." };
    }),
    deletePayment: vi.fn(async () => ({})),
    receiveInCash: vi.fn(async () => ({})),
    ...sobre,
  };
  return { api, criadas };
}

const grupo = { code: "KIM-2026-01", status: "ativo", installments_count: 10, product_amount: 450, admin_fee_pct: 10, start_date: "2026-12-01", due_day: 10, cancel_free_days: 7, cancel_retention_pct: 30 };
const aluno = { full_name: "Fulano de Tal", cpf: "52998224725", email: "f@x.com", phone: "11999990000" };

describe("gerarParcelasDaCota", () => {
  it("cria as 10 parcelas de R$ 49,50 da cota", async () => {
    const t = fakeSupabase({
      consortium_members: { data: { id: "m1", status: "ativo", joined_at: "2026-11-20", consortium_groups: grupo } },
      consortium_installments: (m) => (m.includes("insert") ? {} : { data: [] }),
    });
    const r = await gerarParcelasDaCota({ supabase: t.cliente }, "m1");
    expect(r.criadas).toBe(10);
    const linhas = gravou(t.chamadas, "consortium_installments", "insert")[0]!.args[0] as { amount: number; due_date: string }[];
    expect(linhas).toHaveLength(10);
    expect(linhas.reduce((s, l) => s + Math.round(l.amount * 100), 0)).toBe(49500);
    expect(linhas[0]!.due_date).toBe("2026-12-10");
  });
  it("não duplica: cota que já tem parcelas não recebe de novo", async () => {
    const t = fakeSupabase({
      consortium_members: { data: { id: "m1", status: "ativo", joined_at: "2026-11-20", consortium_groups: grupo } },
      consortium_installments: { data: [{ id: "x" }] },
    });
    expect((await gerarParcelasDaCota({ supabase: t.cliente }, "m1")).criadas).toBe(0);
    expect(gravou(t.chamadas, "consortium_installments", "insert")).toHaveLength(0);
  });
  it("cota que desistiu não recebe parcelas", async () => {
    const t = fakeSupabase({ consortium_members: { data: { id: "m1", status: "desistente", joined_at: "2026-11-20", consortium_groups: grupo } } });
    await expect(gerarParcelasDaCota({ supabase: t.cliente }, "m1")).rejects.toThrow(/desistiu/);
  });
});

const parcelaLinha = (extra: Record<string, unknown> = {}) => ({
  id: "i1", number: 3, due_date: "2027-02-10", amount: 49.5, status: "pendente", asaas_payment_id: null, member_id: "m1",
  consortium_members: { id: "m1", status: "ativo", group_id: "g1", quota_number: 7, students: aluno, guardians: null, consortium_groups: grupo },
  ...extra,
});

describe("cobrarParcela (Asaas, separado das mensalidades)", () => {
  it("cria a cobrança PIX com referência consorcio:<id> e grava o vínculo", async () => {
    const t = fakeSupabase({ consortium_installments: (m) => (m.includes("update") ? { data: [{ id: "i1" }] } : { data: parcelaLinha() }) });
    const { api, criadas } = asaasFalso();
    expect(await cobrarParcela({ supabase: t.cliente, asaas: api }, "i1", "2027-02-01")).toBe("criada");
    expect(criadas[0]).toMatchObject({
      customer: "cus_1", billingType: "PIX", value: 49.5, dueDate: "2027-02-10", externalReference: "consorcio:i1",
    });
    expect(String(criadas[0]!["description"])).toContain("parcela 3/10");
    expect(gravou(t.chamadas, "consortium_installments", "update")[0]!.args[0]).toMatchObject({ asaas_payment_id: "pay_10000" });
    expect(t.chamadas.some((c) => c.tabela === "charges")).toBe(false);
  });
  it("já cobrada: não cria de novo", async () => {
    const t = fakeSupabase({ consortium_installments: { data: parcelaLinha({ asaas_payment_id: "pay_9" }) } });
    const { api } = asaasFalso();
    expect(await cobrarParcela({ supabase: t.cliente, asaas: api }, "i1", "2027-02-01")).toBe("ja_cobrada");
    expect(api.createPayment).not.toHaveBeenCalled();
  });
  it("vencimento passado, paga ou cancelada: recusa", async () => {
    const { api } = asaasFalso();
    for (const [extra, erro] of [
      [{ due_date: "2027-01-01" }, /vencimento já passou/],
      [{ status: "pago" }, /já foi paga/],
      [{ status: "cancelado" }, /cancelada/],
    ] as const) {
      const t = fakeSupabase({ consortium_installments: { data: parcelaLinha(extra) } });
      await expect(cobrarParcela({ supabase: t.cliente, asaas: api }, "i1", "2027-02-01")).rejects.toThrow(erro);
    }
  });
  it("se não conseguir gravar, desfaz a cobrança no Asaas (nada órfão)", async () => {
    const t = fakeSupabase({ consortium_installments: (m) => (m.includes("update") ? { data: [] } : { data: parcelaLinha() }) });
    const { api } = asaasFalso();
    expect(await cobrarParcela({ supabase: t.cliente, asaas: api }, "i1", "2027-02-01")).toBe("ja_cobrada");
    expect(api.deletePayment).toHaveBeenCalledWith("pay_10000");
  });
  it("pagador sem CPF: recusa sem chamar o Asaas", async () => {
    const t = fakeSupabase({
      consortium_installments: {
        data: parcelaLinha({ consortium_members: { ...parcelaLinha().consortium_members, students: { full_name: "Sem Cpf", cpf: null } } }),
      },
    });
    const { api } = asaasFalso();
    await expect(cobrarParcela({ supabase: t.cliente, asaas: api }, "i1", "2027-02-01")).rejects.toThrow(/CPF/);
    expect(api.createPayment).not.toHaveBeenCalled();
  });
});

describe("cobrarParcelasDevidas (agendador)", () => {
  it("cobra só quem vence em até 10 dias, de cota ativa e grupo ativo; falha de uma não para as outras", async () => {
    const mk = (id: string, due: string, extra: Record<string, unknown> = {}) => {
      const p = parcelaLinha({ id, due_date: due });
      return { ...p, consortium_members: { ...p.consortium_members, ...extra } };
    };
    const lista = [
      mk("a", "2027-02-05"),
      mk("longe", "2027-03-30"),
      mk("grupo_parado", "2027-02-06", { consortium_groups: { ...grupo, status: "suspenso" } }),
      mk("desistente", "2027-02-07", { status: "desistente" }),
      mk("quebra", "2027-02-08"),
      mk("b", "2027-02-09"),
    ];
    const t = fakeSupabase({ consortium_installments: (m) => (m.includes("update") ? { data: [{ id: "x" }] } : { data: lista }) });
    const cliente = t.cliente;
    const { api } = asaasFalso({
      createPayment: vi.fn(async (d) => {
        if (String(d.externalReference).endsWith("quebra")) throw new Error("Asaas fora do ar");
        return { id: `pay_${d.externalReference.slice(-1)}0000`, invoiceUrl: null, pixCopyPaste: null };
      }),
    });
    const r = await cobrarParcelasDevidas({ supabase: cliente, asaas: api }, { hoje: "2027-02-01" });
    expect(r.criadas).toBe(2);
    expect(r.falhas).toHaveLength(1);
    expect(r.falhas[0]).toContain("quebra");
    expect(r.puladas).toBe(3);
  });
});

describe("tratarEventoDoAsaas (webhook)", () => {
  it("cobrança que não é do consórcio: devolve false e não grava nada (segue o fluxo das mensalidades)", async () => {
    const t = fakeSupabase({ consortium_installments: { data: null } });
    expect(await tratarEventoDoAsaas(t.cliente, "PAYMENT_RECEIVED", { id: "pay_x", externalReference: "abc:2026-12-10" })).toBe(false);
    expect(gravou(t.chamadas, "consortium_installments", "update")).toHaveLength(0);
    expect(gravou(t.chamadas, "consortium_payments", "insert")).toHaveLength(0);
  });
  it("cobrança com referência do consórcio mas sem parcela local: é do consórcio (true), nunca vira mensalidade", async () => {
    const t = fakeSupabase({ consortium_installments: { data: null } });
    expect(await tratarEventoDoAsaas(t.cliente, "PAYMENT_RECEIVED", { id: "pay_x", externalReference: "consorcio:zzz" })).toBe(true);
  });
  it("pagamento recebido: parcela paga e lançamento gravado uma vez", async () => {
    const t = fakeSupabase({
      consortium_installments: (m) => (m.includes("update") ? { data: [{ id: "i1" }] } : m.includes("limit") ? { data: [{ id: "outra" }] } : { data: { id: "i1", member_id: "m1", amount: 49.5, status: "pendente" } }),
    });
    expect(await tratarEventoDoAsaas(t.cliente, "PAYMENT_RECEIVED", { id: "pay_1", value: 49.5, billingType: "PIX" })).toBe(true);
    expect(gravou(t.chamadas, "consortium_payments", "insert")).toHaveLength(1);
    expect(gravou(t.chamadas, "consortium_payments", "insert")[0]!.args[0]).toMatchObject({ amount: 49.5, method: "pix", source: "asaas", installment_id: "i1" });
  });
  it("webhook repetido: parcela já paga não lança pagamento de novo", async () => {
    const t = fakeSupabase({
      consortium_installments: (m) => (m.includes("update") ? { data: [] } : { data: { id: "i1", member_id: "m1", amount: 49.5, status: "pago" } }),
    });
    await tratarEventoDoAsaas(t.cliente, "PAYMENT_CONFIRMED", { id: "pay_1", value: 49.5 });
    expect(gravou(t.chamadas, "consortium_payments", "insert")).toHaveLength(0);
  });
  it("última parcela paga: a cota fica quitada", async () => {
    const t = fakeSupabase({
      consortium_installments: (m) => (m.includes("update") ? { data: [{ id: "i1" }] } : m.includes("limit") ? { data: [] } : { data: { id: "i1", member_id: "m1", amount: 49.5, status: "pendente" } }),
    });
    await tratarEventoDoAsaas(t.cliente, "PAYMENT_RECEIVED", { id: "pay_1", value: 49.5 });
    expect(gravou(t.chamadas, "consortium_members", "update")[0]!.args[0]).toEqual({ status: "quitado" });
  });
  it("atraso marca vencida; cobrança apagada no Asaas NÃO cancela a parcela, só libera para cobrar de novo", async () => {
    const t = fakeSupabase({ consortium_installments: { data: { id: "i1", member_id: "m1", amount: 49.5, status: "pendente" } } });
    await tratarEventoDoAsaas(t.cliente, "PAYMENT_OVERDUE", { id: "pay_1" });
    await tratarEventoDoAsaas(t.cliente, "PAYMENT_DELETED", { id: "pay_1" });
    const ups = gravou(t.chamadas, "consortium_installments", "update").map((c) => c.args[0]);
    expect(ups).toEqual([{ status: "vencido" }, { asaas_payment_id: null, invoice_url: null, pix_copy_paste: null }]);
    expect(t.chamadas.some((c) => c.tabela === "charges")).toBe(false);
  });
});

describe("pagamento em parcela cancelada", () => {
  it("o dinheiro é lançado (nunca some) e vai para a auditoria, sem reabrir a parcela", async () => {
    const t = fakeSupabase({
      consortium_installments: (m) => (m.includes("update") ? { data: [] } : { data: { id: "i1", member_id: "m1", amount: 49.5, status: "cancelado" } }),
      consortium_payments: (m) => (m.includes("insert") ? {} : { data: [] }),
    });
    await tratarEventoDoAsaas(t.cliente, "PAYMENT_RECEIVED", { id: "pay_1", value: 49.5, billingType: "PIX" });
    expect(gravou(t.chamadas, "consortium_payments", "insert")[0]!.args[0]).toMatchObject({ installment_id: "i1", amount: 49.5, source: "asaas" });
    expect(gravou(t.chamadas, "consortium_audit_logs", "insert")[0]!.args[0]).toMatchObject({ action: "recebido_em_parcela_cancelada" });
  });
});

describe("baixarParcelaManual", () => {
  const base = { id: "i1", member_id: "m1", amount: 49.5, status: "pendente", asaas_payment_id: "pay_1", consortium_members: { group_id: "g1" } };
  it("encerra a cobrança no Asaas, marca paga e lança o pagamento manual", async () => {
    const t = fakeSupabase({
      consortium_installments: (m) => (m.includes("update") ? { data: [{ id: "i1" }] } : m.includes("limit") ? { data: [{ id: "o" }] } : { data: base }),
    });
    const { api } = asaasFalso();
    await baixarParcelaManual({ supabase: t.cliente, asaas: api }, { installmentId: "i1", forma: "dinheiro", pagoEm: "2027-02-05", usuarioId: "u1" });
    expect(api.receiveInCash).toHaveBeenCalledWith("pay_1", { paymentDate: "2027-02-05", value: 49.5, notifyCustomer: false });
    expect(gravou(t.chamadas, "consortium_payments", "insert")[0]!.args[0]).toMatchObject({ method: "dinheiro", source: "manual", received_by: "u1" });
    expect(gravou(t.chamadas, "consortium_audit_logs", "insert")[0]!.args[0]).toMatchObject({ action: "baixa_manual", actor: "u1" });
  });
  it("parcela já paga ou cancelada: recusa", async () => {
    const { api } = asaasFalso();
    for (const [status, erro] of [["pago", /já foi recebida/], ["cancelado", /cancelada/]] as const) {
      const t = fakeSupabase({ consortium_installments: { data: { ...base, status } } });
      await expect(baixarParcelaManual({ supabase: t.cliente, asaas: api }, { installmentId: "i1", forma: "pix", pagoEm: "2027-02-05", usuarioId: "u1" })).rejects.toThrow(erro);
    }
  });
  it("falha no Asaas: não marca nada como pago", async () => {
    const t = fakeSupabase({ consortium_installments: { data: base } });
    const { api } = asaasFalso({ receiveInCash: vi.fn(async () => { throw new Error("fora do ar"); }) });
    await expect(baixarParcelaManual({ supabase: t.cliente, asaas: api }, { installmentId: "i1", forma: "pix", pagoEm: "2027-02-05", usuarioId: "u1" })).rejects.toThrow(/Falha ao encerrar a cobrança/);
    expect(gravou(t.chamadas, "consortium_payments", "insert")).toHaveLength(0);
  });
});

describe("desistirDaCota", () => {
  const membro = (joined: string, status = "ativo") => ({ id: "m1", group_id: "g1", status, joined_at: joined, consortium_groups: { cancel_free_days: 7, cancel_retention_pct: 30 } });
  const parcelas = [
    { id: "p1", status: "pago", amount: 49.5, paid_amount: 49.5, asaas_payment_id: "pay_1" },
    { id: "p2", status: "pago", amount: 49.5, paid_amount: 49.5, asaas_payment_id: "pay_2" },
    { id: "p3", status: "pendente", amount: 49.5, paid_amount: null, asaas_payment_id: "pay_3" },
    { id: "p4", status: "pendente", amount: 49.5, paid_amount: null, asaas_payment_id: null },
  ];
  const montar = (joined: string, extra: Record<string, unknown> = {}) =>
    fakeSupabase({
      consortium_members: { data: membro(joined) },
      consortium_installments: { data: parcelas },
      consortium_deliveries: { data: { status: "aguardando_contemplacao" } },
      consortium_payments: { data: [{ amount: 49.5 }, { amount: 49.5 }] },
      consortium_withdrawals: (m) => (m.includes("insert") ? {} : { data: null }),
      ...extra,
    });

  it("depois dos 7 dias retém 30% do pago, devolve 70% e cancela o que falta (inclusive no Asaas)", async () => {
    const t = montar("2027-01-01");
    const { api } = asaasFalso();
    const r = await desistirDaCota({ supabase: t.cliente, asaas: api }, { memberId: "m1", hoje: "2027-02-01", usuarioId: "u1" });
    expect(r).toMatchObject({ semCusto: false, pago: 99, retido: 29.7, devolver: 69.3, parcelasCanceladas: 2 });
    expect(api.deletePayment).toHaveBeenCalledTimes(1);
    expect(api.deletePayment).toHaveBeenCalledWith("pay_3");
    expect(gravou(t.chamadas, "consortium_withdrawals", "insert")[0]!.args[0]).toMatchObject({ paid_total: 99, retained: 29.7, refund_due: 69.3, refund_status: "pendente", created_by: "u1" });
    expect(gravou(t.chamadas, "consortium_members", "update")[0]!.args[0]).toEqual({ status: "desistente" });
  });
  it("cota já contemplada não desiste com devolução (e nada muda)", async () => {
    const t = montar("2027-01-01", { consortium_deliveries: { data: { status: "contemplado" } } });
    const { api } = asaasFalso();
    await expect(desistirDaCota({ supabase: t.cliente, asaas: api }, { memberId: "m1", hoje: "2027-02-01", usuarioId: "u1" })).rejects.toThrow(/já foi contemplada/);
    expect(api.deletePayment).not.toHaveBeenCalled();
    expect(gravou(t.chamadas, "consortium_installments", "update")).toHaveLength(0);
    expect(gravou(t.chamadas, "consortium_withdrawals", "insert")).toHaveLength(0);
  });
  it("dentro dos 7 dias devolve tudo", async () => {
    const t = montar("2027-01-28");
    const { api } = asaasFalso();
    const r = await desistirDaCota({ supabase: t.cliente, asaas: api }, { memberId: "m1", hoje: "2027-02-01", usuarioId: "u1" });
    expect(r).toMatchObject({ semCusto: true, retido: 0, devolver: 99 });
  });
  it("falha ao cancelar a cobrança no Asaas: nada muda no banco", async () => {
    const t = montar("2027-01-01");
    const { api } = asaasFalso({ deletePayment: vi.fn(async () => { throw new Error("500 indisponível"); }) });
    await expect(desistirDaCota({ supabase: t.cliente, asaas: api }, { memberId: "m1", hoje: "2027-02-01", usuarioId: "u1" })).rejects.toThrow(/cancelar a cobrança/);
    expect(gravou(t.chamadas, "consortium_installments", "update")).toHaveLength(0);
    expect(gravou(t.chamadas, "consortium_withdrawals", "insert")).toHaveLength(0);
    expect(gravou(t.chamadas, "consortium_members", "update")).toHaveLength(0);
  });
  it("cobrança que já não existe no Asaas (404) não impede a desistência", async () => {
    const t = montar("2027-01-01");
    const { api } = asaasFalso({ deletePayment: vi.fn(async () => { throw new Error("Asaas API error: 404"); }) });
    const r = await desistirDaCota({ supabase: t.cliente, asaas: api }, { memberId: "m1", hoje: "2027-02-01", usuarioId: "u1" });
    expect(r.parcelasCanceladas).toBe(2);
  });
  it("cota já cancelada: recusa", async () => {
    const t = fakeSupabase({ consortium_members: { data: membro("2027-01-01", "cancelado") }, consortium_withdrawals: { data: null } });
    const { api } = asaasFalso();
    await expect(desistirDaCota({ supabase: t.cliente, asaas: api }, { memberId: "m1", hoje: "2027-02-01", usuarioId: "u1" })).rejects.toThrow(/já está encerrada/);
  });
  it("refazer depois de uma falha no meio não duplica o registro da desistência", async () => {
    const t = montar("2027-01-01", { consortium_withdrawals: { data: { id: "w1" } }, consortium_members: { data: membro("2027-01-01", "desistente") } });
    const { api } = asaasFalso();
    await desistirDaCota({ supabase: t.cliente, asaas: api }, { memberId: "m1", hoje: "2027-02-01", usuarioId: "u1" });
    expect(gravou(t.chamadas, "consortium_withdrawals", "insert")).toHaveLength(0);
  });
});

describe("marcarVencidas (rede de segurança do webhook)", () => {
  it("só vira vencida a parcela PENDENTE com vencimento anterior a hoje", async () => {
    const t = fakeSupabase({ consortium_installments: { data: [{ id: "a" }, { id: "b" }] } });
    expect(await marcarVencidas({ supabase: t.cliente }, "2027-02-20")).toBe(2);
    const ch = t.chamadas.filter((c) => c.tabela === "consortium_installments");
    expect(ch.find((c) => c.metodo === "update")!.args[0]).toEqual({ status: "vencido" });
    expect(ch.find((c) => c.metodo === "eq")!.args).toEqual(["status", "pendente"]);
    expect(ch.find((c) => c.metodo === "lt")!.args).toEqual(["due_date", "2027-02-20"]);
  });
});

describe("horaDoPagamento (regra do sorteio)", () => {
  const agora = new Date("2026-11-27T22:00:00Z"); // 19:00 em Brasília
  it("aviso que chega depois: vale o dia real do pagamento informado pelo Asaas (meio-dia de Brasília)", () => {
    expect(horaDoPagamento({ clientPaymentDate: "2026-11-26" }, agora)).toBe("2026-11-26T12:00:00-03:00");
    expect(horaDoPagamento({ paymentDate: "2026-11-25" }, agora)).toBe("2026-11-25T12:00:00-03:00");
  });
  it("pagamento do mesmo dia (ou sem data): vale a hora em que o aviso chegou", () => {
    expect(horaDoPagamento({ clientPaymentDate: "2026-11-27" }, agora)).toBe(agora.toISOString());
    expect(horaDoPagamento({}, agora)).toBe(agora.toISOString());
    expect(horaDoPagamento(null, agora)).toBe(agora.toISOString());
  });
});
