import { describe, expect, it, vi } from "vitest";
import { memSupabase, type Linha, type Tabelas } from "@/test/mem-supabase";
import { cancelarGruposAbertosDaCobranca, criarPagamentoAgrupado, ErroAgrupado, tratarEventoDoGrupo } from "./pagamento-agrupado.server";

const CPF = "52998224725";
const REGRA = { multa: 2, jurosMensal: 1 };

function cenario(extra: { cartaoDoFilho?: boolean; outroPagador?: boolean; vencidaDoFilho?: boolean } = {}) {
  const luiz: Linha = { id: "s1", full_name: "Luiz Lincon", cpf: CPF, email: "l@x.com", phone: "11999990001" };
  const pedro: Linha = { id: "s2", full_name: "Pedro Lincon", cpf: null, email: null, phone: null };
  const titular: Linha = { full_name: "Luiz Lincon", cpf: extra.outroPagador ? "11144477735" : CPF, email: "l@x.com", phone: "11999990001" };
  const bd: Tabelas = {
    charges: [
      { id: "c1", amount: 100, due_date: "2026-12-10", status: "pendente", product_id: null, payment_method: "pix", student_id: "s1", asaas_payment_id: "pay_1", students: luiz, enrollments: { pix_automatic_status: null, pix_automatic_authorization_id: null, guardians: null } },
      { id: "c2", amount: 100, due_date: extra.vencidaDoFilho ? "2026-11-10" : "2026-12-10", status: extra.vencidaDoFilho ? "vencido" : "pendente", product_id: null, payment_method: extra.cartaoDoFilho ? "cartao_credito" : "pix", student_id: "s2", asaas_payment_id: "pay_2", students: pedro, enrollments: { pix_automatic_status: null, pix_automatic_authorization_id: null, guardians: titular } },
    ],
    pagamentos_agrupados: [],
    pagamentos_agrupados_itens: [],
  };
  const { cliente } = memSupabase(bd, {
    unico: { pagamentos_agrupados_itens: [{ cols: ["charge_id"], onde: (l) => l["ativo"] !== false }] },
    // default do banco: item nasce ativo
    aoInserir: (t, l) => {
      if (t === "pagamentos_agrupados_itens") l["ativo"] ??= true;
    },
    // gatilho do banco: grupo que deixa de estar aberto libera as cobranças
    aoAtualizar: (t, l, todos) => {
      if (t === "pagamentos_agrupados" && l["status"] !== "aberto") for (const i of todos["pagamentos_agrupados_itens"]!) if (i["grupo_id"] === l["id"]) i["ativo"] = false;
    },
  });
  const criados: Linha[] = [];
  const apagados: string[] = [];
  const asaas = {
    getOrCreateCustomer: vi.fn(async (c: { cpfCnpj: string }) => ({ id: `cus_${c.cpfCnpj}` })),
    createPayment: vi.fn(async (d: Linha) => {
      criados.push(d);
      return { id: `pay_grupo_${criados.length}`, invoiceUrl: "https://asaas.test/grupo", pixQrCode: "QR", pixCopyPaste: "PIX-UNICO" };
    }),
    deletePayment: vi.fn(async (id: string) => {
      apagados.push(id);
      return {};
    }),
  };
  return { bd, cliente, asaas, criados, apagados };
}

const criar = (c: ReturnType<typeof cenario>, ids = ["c1", "c2"], doUsuario?: unknown) =>
  criarPagamentoAgrupado({ doUsuario: doUsuario ?? c.cliente, admin: c.cliente, asaas: c.asaas, userId: "u1", chargeIds: ids, hoje: "2026-12-05", regra: REGRA });

describe("criarPagamentoAgrupado: 1 PIX para 2 cobranças (R$ 100 + R$ 100)", () => {
  it("gera UM pagamento de R$ 200 no nome do titular e guarda os dois itens", async () => {
    const c = cenario();
    const r = await criar(c);
    expect(r).toMatchObject({ valorTotal: 200, pixCopyPaste: "PIX-UNICO", pixQrCode: "QR", itens: [{ chargeId: "c1", valor: 100 }, { chargeId: "c2", valor: 100 }] });
    expect(c.asaas.createPayment).toHaveBeenCalledTimes(1);
    expect(c.criados[0]).toMatchObject({ customer: `cus_${CPF}`, billingType: "PIX", value: 200, dueDate: "2026-12-06", externalReference: `grupo:${r.grupoId}` });
    expect(String(c.criados[0]!["description"])).toContain("Luiz + Pedro");
    expect(c.bd["pagamentos_agrupados"]![0]).toMatchObject({ status: "aberto", valor_total: 200, created_by: "u1", asaas_payment_id: "pay_grupo_1" });
    expect(c.bd["pagamentos_agrupados_itens"]).toHaveLength(2);
    // as cobranças individuais continuam como estavam (cada uma com o próprio PIX) até o PIX único ser pago
    expect(c.bd["charges"]!.map((x) => x["status"])).toEqual(["pendente", "pendente"]);
  });

  it("o valor é calculado no servidor, com multa e juros de quem está em atraso", async () => {
    const c = cenario({ vencidaDoFilho: true }); // c2 venceu há 25 dias: +2,00 multa +0,83 juros
    const r = await criar(c);
    expect(r.itens[1]).toMatchObject({ chargeId: "c2", valor: 102.83, acrescimo: 2.83 });
    expect(r.valorTotal).toBe(202.83);
  });

  it("cartão de crédito não entra: cada aluno tem o próprio débito", async () => {
    const c = cenario({ cartaoDoFilho: true });
    await expect(criar(c)).rejects.toThrow(/PIX/);
    expect(c.asaas.createPayment).not.toHaveBeenCalled();
  });

  it("pagadores diferentes (CPF) não se juntam", async () => {
    const c = cenario({ outroPagador: true });
    await expect(criar(c)).rejects.toBeInstanceOf(ErroAgrupado);
    expect(c.asaas.createPayment).not.toHaveBeenCalled();
  });

  it("cobrança que a pessoa não pode ver (outra família) é recusada", async () => {
    const c = cenario();
    const { cliente: restrito } = memSupabase({ charges: [c.bd["charges"]![0]!] }); // só enxerga a c1
    await expect(criar(c, ["c1", "c2"], restrito)).rejects.toThrow(/não foi encontrada/);
    expect(c.asaas.createPayment).not.toHaveBeenCalled();
  });

  it("refazer o grupo cancela o anterior (a cobrança só fica em um PIX único aberto)", async () => {
    const c = cenario();
    const a = await criar(c);
    const b = await criar(c);
    expect(c.bd["pagamentos_agrupados"]!.find((g) => g["id"] === a.grupoId)!["status"]).toBe("cancelado");
    expect(c.bd["pagamentos_agrupados"]!.find((g) => g["id"] === b.grupoId)!["status"]).toBe("aberto");
    expect(c.apagados).toContain("pay_grupo_1"); // o PIX único antigo saiu do ar no Asaas
  });

  it("falha ao gravar: não deixa PIX solto no Asaas", async () => {
    const c = cenario();
    const quebrado = { from: (t: string) => (t === "pagamentos_agrupados" ? { insert: async () => ({ error: new Error("falhou") }) } : (c.cliente as any).from(t)) };
    await expect(criarPagamentoAgrupado({ doUsuario: c.cliente, admin: quebrado, asaas: c.asaas, userId: "u1", chargeIds: ["c1", "c2"], hoje: "2026-12-05", regra: REGRA })).rejects.toThrow();
    expect(c.apagados).toContain("pay_grupo_1");
  });
});

describe("tratarEventoDoGrupo: o PIX único foi pago", () => {
  async function pago() {
    const c = cenario();
    const r = await criar(c);
    const ativados: string[] = [];
    const deps = {
      admin: c.cliente,
      asaas: c.asaas,
      ativar: async (id: string) => {
        ativados.push(id);
        const ch = c.bd["charges"]!.find((x) => x["id"] === id)!;
        ch["status"] = "pago";
      },
    };
    const evento = (e: string) => tratarEventoDoGrupo(deps, e, { id: "pay_grupo_1", externalReference: `grupo:${r.grupoId}`, value: 200 });
    return { c, r, ativados, evento };
  }

  it("dá baixa nas duas cobranças juntas, grava o valor de cada uma e cancela os PIX individuais", async () => {
    const { c, ativados, evento } = await pago();
    expect(await evento("PAYMENT_RECEIVED")).toBe(true);
    expect(ativados).toEqual(["c1", "c2"]);
    expect(c.bd["charges"]!.map((x) => [x["status"], x["paid_amount"], x["payment_method"]])).toEqual([["pago", 100, "pix"], ["pago", 100, "pix"]]);
    expect(c.apagados).toEqual(expect.arrayContaining(["pay_1", "pay_2"]));
    expect(c.bd["pagamentos_agrupados"]![0]).toMatchObject({ status: "pago" });
  });

  it("reenvio do Asaas não paga duas vezes", async () => {
    const { ativados, evento } = await pago();
    await evento("PAYMENT_RECEIVED");
    await evento("PAYMENT_CONFIRMED");
    expect(ativados).toEqual(["c1", "c2"]);
  });

  it("uma das cobranças já tinha sido paga sozinha: não repete a baixa e avisa que veio dinheiro a mais", async () => {
    const { c, ativados, evento } = await pago();
    c.bd["charges"]![0]!["status"] = "pago";
    await evento("PAYMENT_RECEIVED");
    expect(ativados).toEqual(["c2"]);
    expect(String(c.bd["pagamentos_agrupados"]![0]!["observacao"])).toMatch(/Pago a mais/);
  });

  it("PIX único vencido ou cancelado: o grupo fecha e as cobranças voltam a valer sozinhas", async () => {
    const { c, evento } = await pago();
    await evento("PAYMENT_OVERDUE");
    expect(c.bd["pagamentos_agrupados"]![0]).toMatchObject({ status: "cancelado" });
    expect(c.bd["charges"]!.map((x) => x["status"])).toEqual(["pendente", "pendente"]);
  });

  it("pagamento comum (sem grupo) não é tratado aqui", async () => {
    const { c } = await pago();
    const r = await tratarEventoDoGrupo({ admin: c.cliente, asaas: c.asaas, ativar: async () => undefined }, "PAYMENT_RECEIVED", { id: "pay_1", externalReference: "m1:2026-12-10" });
    expect(r).toBe(false);
  });
});

describe("cobrança paga sozinha cancela o PIX único que a continha", () => {
  it("o grupo cai e o PIX único sai do ar no Asaas", async () => {
    const c = cenario();
    const r = await criar(c);
    expect(await cancelarGruposAbertosDaCobranca(c.cliente, c.asaas, "c1")).toBe(1);
    expect(c.bd["pagamentos_agrupados"]!.find((g) => g["id"] === r.grupoId)!["status"]).toBe("cancelado");
    expect(c.apagados).toContain("pay_grupo_1");
    // chamar de novo não faz nada: a cobrança já foi liberada
    expect(await cancelarGruposAbertosDaCobranca(c.cliente, c.asaas, "c1")).toBe(0);
    expect(c.apagados.filter((x) => x === "pay_grupo_1")).toHaveLength(1);
  });
});
