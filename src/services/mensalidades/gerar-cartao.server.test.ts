import { describe, it, expect, vi } from "vitest";
import { fakeSupabase } from "@/test/fake-supabase";
import { gerarMensalidades } from "./gerar.server";

vi.mock("@/services/regra-atraso.server", () => ({ carregarRegraAtraso: async () => ({ multa: 2, juros: 1 }) }));

type Pedido = { billingType: string; creditCardToken?: string; remoteIp?: string; value: number; dueDate: string; externalReference?: string; fine?: { value: number } };

async function rodar(opts: {
  ciclo?: "mensal" | "semestral";
  ultimoVencimento: string;
  hoje: string;
  cartao?: { status: string; token?: string; remote_ip?: string | null } | null;
  antecipar?: boolean;
  /** O que o Asaas faz ao receber a cobrança no cartão. */
  aoCobrarNoCartao?: "aprovar" | "recusar" | "falhar" | "pendente";
  jaExisteNoAsaas?: { id: string; status: string } | null;
}) {
  const pedidos: Pedido[] = [];
  const matricula = {
    id: "m1",
    student_id: "s1",
    cycle: opts.ciclo ?? "mensal",
    due_day: Number(opts.ultimoVencimento.slice(8)),
    monthly_amount: 100,
    end_date: null,
    pix_automatic_authorization_id: null,
    pix_automatic_status: null,
    payment_method: "cartao_credito",
    cartao_id: opts.cartao === null || opts.cartao === undefined ? null : "k1",
    cartoes_salvos: opts.cartao ? { id: "k1", token: "tok_secreto", remote_ip: "200.1.2.3", ...opts.cartao } : null,
    plans: { name: "Guerreiro" },
    students: { full_name: "Aluno Teste", cpf: "52998224725", email: null, phone: null },
    guardians: null,
  };
  const { cliente, chamadas } = fakeSupabase({
    enrollments: (m) => (m.includes("update") ? {} : { data: [matricula] }),
    plan_prices: { data: { monthly_amount: 100 } },
    charges: (m) => (m.includes("insert") ? {} : m.includes("maybeSingle") ? { data: { id: "charge_1" } } : { data: [{ due_date: opts.ultimoVencimento }] }),
    cartoes_salvos: {},
  });
  const baixas: string[] = [];
  const asaas = {
    getOrCreateCustomer: async () => ({ id: "cus_1" }),
    buscarPagamentoPorReferencia: async () => opts.jaExisteNoAsaas ?? null,
    createPayment: async (d: Pedido) => {
      pedidos.push(d);
      if (d.billingType === "CREDIT_CARD") {
        if (opts.aoCobrarNoCartao === "recusar") throw new Error('Asaas API error: 400 {"errors":[{"description":"Transação não autorizada"}]}');
        if (opts.aoCobrarNoCartao === "falhar") throw new Error("Asaas API error: 503 {}");
        return { id: "pay_cartao", status: opts.aoCobrarNoCartao === "pendente" ? "PENDING" : "CONFIRMED", invoiceUrl: null };
      }
      return { id: "pay_fatura", status: "PENDING", invoiceUrl: "https://asaas/i/1" };
    },
    deletePayment: vi.fn(async () => ({})),
  };
  const r = await gerarMensalidades({
    supabase: cliente,
    asaas: asaas as never,
    agora: new Date(`${opts.hoje}T15:00:00Z`),
    aoPagarNoCartao: async (id) => void baixas.push(id),
    ...(opts.antecipar ? { antecipar: true, matriculaId: "m1" } : {}),
  });
  return { r, pedidos, chamadas, baixas, asaas };
}

const ATIVO = { status: "ativo" } as const;
const atualizouCartao = (chamadas: Awaited<ReturnType<typeof rodar>>["chamadas"]) =>
  chamadas.find((c) => c.tabela === "cartoes_salvos" && c.metodo === "update")?.args[0] as { status?: string } | undefined;

describe("recorrência no cartão salvo", () => {
  it("no dia do vencimento cobra no token, com o IP de quem autorizou, e dá baixa na hora", async () => {
    const { r, pedidos, chamadas, baixas } = await rodar({ ultimoVencimento: "2026-10-15", hoje: "2026-11-15", cartao: ATIVO });
    expect(r.geradas).toBe(1);
    expect(pedidos).toHaveLength(1);
    expect(pedidos[0]).toMatchObject({ billingType: "CREDIT_CARD", creditCardToken: "tok_secreto", remoteIp: "200.1.2.3", value: 100, dueDate: "2026-11-15", externalReference: "m1:2026-11-15" });
    const ins = chamadas.find((c) => c.tabela === "charges" && c.metodo === "insert")?.args[0] as { payment_method: string; asaas_payment_id: string };
    expect(ins).toMatchObject({ payment_method: "cartao_credito", asaas_payment_id: "pay_cartao" });
    expect(baixas).toEqual(["charge_1"]);
  });

  it("a multa por atraso é a MESMA no cartão e na fatura/PIX (vem da regra das configurações)", async () => {
    const cartao = await rodar({ ultimoVencimento: "2026-10-15", hoje: "2026-11-15", cartao: ATIVO });
    const pix = await rodar({ ultimoVencimento: "2026-10-15", hoje: "2026-11-10", cartao: null });
    expect(cartao.pedidos[0]!.fine).toEqual({ value: 2 });
    expect(pix.pedidos[0]!.fine).toEqual({ value: 2 });
  });

  it("antes do dia NÃO cobra (o Asaas captura na criação): nada é gerado", async () => {
    const { r, pedidos } = await rodar({ ultimoVencimento: "2026-10-15", hoje: "2026-11-10", cartao: ATIVO });
    expect(r.geradas).toBe(0);
    expect(pedidos).toHaveLength(0);
  });

  it("semestral no cartão não cobra as parcelas futuras de uma vez", async () => {
    const { r, pedidos } = await rodar({ ciclo: "semestral", ultimoVencimento: "2026-10-15", hoje: "2026-10-20", cartao: ATIVO });
    expect(r.geradas).toBe(0);
    expect(pedidos).toHaveLength(0);
  });

  it("pendente de análise: grava a cobrança, mas só dá baixa quando o Asaas confirmar (webhook)", async () => {
    const { r, baixas } = await rodar({ ultimoVencimento: "2026-10-15", hoje: "2026-11-15", cartao: ATIVO, aoCobrarNoCartao: "pendente" });
    expect(r.geradas).toBe(1);
    expect(baixas).toEqual([]);
  });

  it("recusado pela operadora: marca o cartão como recusado e gera a fatura do mês", async () => {
    const { r, pedidos, chamadas, baixas } = await rodar({ ultimoVencimento: "2026-10-15", hoje: "2026-11-15", cartao: ATIVO, aoCobrarNoCartao: "recusar" });
    expect(pedidos.map((p) => p.billingType)).toEqual(["CREDIT_CARD", "UNDEFINED"]);
    expect(pedidos[1]).not.toHaveProperty("creditCardToken");
    expect(atualizouCartao(chamadas)).toMatchObject({ status: "recusado" });
    expect(r.geradas).toBe(1);
    expect(r.falhas).toEqual([]);
    expect(baixas).toEqual([]);
  });

  it("erro de rede/servidor NÃO é recusa: não marca o cartão e não gera fatura (tenta de novo no próximo ciclo)", async () => {
    const { r, pedidos, chamadas } = await rodar({ ultimoVencimento: "2026-10-15", hoje: "2026-11-15", cartao: ATIVO, aoCobrarNoCartao: "falhar" });
    expect(pedidos.map((p) => p.billingType)).toEqual(["CREDIT_CARD"]);
    expect(atualizouCartao(chamadas)).toBeUndefined();
    expect(r.geradas).toBe(0);
    expect(r.falhas).toHaveLength(1);
  });

  it("tentativa anterior que expirou mas cobrou: reaproveita a cobrança do Asaas e NÃO cobra o cartão de novo", async () => {
    const { r, pedidos, chamadas, baixas } = await rodar({ ultimoVencimento: "2026-10-15", hoje: "2026-11-15", cartao: ATIVO, jaExisteNoAsaas: { id: "pay_antiga", status: "CONFIRMED" } });
    expect(pedidos).toHaveLength(0);
    const ins = chamadas.find((c) => c.tabela === "charges" && c.metodo === "insert")?.args[0] as { asaas_payment_id: string };
    expect(ins.asaas_payment_id).toBe("pay_antiga");
    expect(baixas).toEqual(["charge_1"]);
    expect(r.geradas).toBe(1);
  });

  it("cobrança no cartão já capturada nunca é apagada, nem se a gravação falhar", async () => {
    const pedidos: Pedido[] = [];
    const { cliente } = fakeSupabase({
      enrollments: { data: [{ id: "m1", student_id: "s1", cycle: "mensal", due_day: 15, monthly_amount: 100, end_date: null, payment_method: "cartao_credito", cartao_id: "k1", cartoes_salvos: { id: "k1", token: "t", remote_ip: "1.1.1.1", status: "ativo" }, plans: { name: "G" }, students: { full_name: "A B", cpf: "52998224725", email: null, phone: null }, guardians: null }] },
      charges: (m) => (m.includes("insert") ? { error: { code: "XX000", message: "falha" } } : { data: [{ due_date: "2026-10-15" }] }),
    });
    const deletePayment = vi.fn(async () => ({}));
    const r = await gerarMensalidades({
      supabase: cliente,
      agora: new Date("2026-11-15T15:00:00Z"),
      asaas: {
        getOrCreateCustomer: async () => ({ id: "c" }),
        createPayment: async (d: Pedido) => (pedidos.push(d), { id: "pay_x", status: "CONFIRMED" }),
        deletePayment,
      } as never,
    });
    expect(deletePayment).not.toHaveBeenCalled();
    expect(r.falhas).toHaveLength(1);
  });

  it.each([
    ["cartão recusado antes", { status: "recusado" }],
    ["cartão removido", { status: "removido" }],
    ["sem IP de quem autorizou", { status: "ativo", remote_ip: null }],
    ["sem cartão salvo (matrícula antiga)", null],
  ])("%s: segue como fatura, sem token", async (_nome, cartao) => {
    const { pedidos } = await rodar({ ultimoVencimento: "2026-10-15", hoje: "2026-11-10", cartao });
    expect(pedidos.every((p) => p.billingType === "UNDEFINED")).toBe(true);
    expect(pedidos.some((p) => "creditCardToken" in p)).toBe(false);
  });

  it("antecipar (admin) com cartão gera fatura, sem debitar o cartão antes da data", async () => {
    const { pedidos } = await rodar({ ultimoVencimento: "2026-10-15", hoje: "2026-11-01", cartao: ATIVO, antecipar: true });
    expect(pedidos).toHaveLength(1);
    expect(pedidos[0]).toMatchObject({ billingType: "UNDEFINED", dueDate: "2026-11-15" });
    expect(pedidos[0]).not.toHaveProperty("creditCardToken");
  });

  it("a coluna do token nunca vai para a tela: o token só é lido no servidor (select da matrícula)", async () => {
    const { chamadas } = await rodar({ ultimoVencimento: "2026-10-15", hoje: "2026-11-15", cartao: ATIVO });
    const sel = chamadas.find((c) => c.tabela === "enrollments" && c.metodo === "select")?.args[0] as string;
    expect(sel).toContain("cartoes_salvos:cartao_id(id, token, status, remote_ip)");
  });
});
