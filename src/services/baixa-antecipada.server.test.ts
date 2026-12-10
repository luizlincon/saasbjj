import { describe, expect, it, vi } from "vitest";
import { fakeSupabase, gravou } from "@/test/fake-supabase";
import { BaixaAntecipadaError } from "@/lib/baixa-antecipada";
import { baixarMesesAntecipado, montarPrevia } from "./baixa-antecipada.server";

const MATRICULA = {
  id: "m1",
  student_id: "s1",
  status: "ativa",
  due_day: 10,
  monthly_amount: 210,
  end_date: null,
  pix_automatic_status: null,
  pix_automatic_authorization_id: null,
  plans: { name: "Kids" },
};
const PAGA = { id: "c0", due_date: "2026-12-10", status: "pago", amount: 210, product_id: null, description: "Matrícula", notes: null, cancelada_por_trava: false };

interface Cenario {
  matricula?: Record<string, unknown> | null;
  cobrancas?: Record<string, unknown>[];
  /** Respostas sucessivas dos INSERTs em `charges`. */
  inserts?: Array<{ error?: unknown }>;
  /** Cobrança devolvida por leituras únicas (baixa manual / releitura após 23505). */
  unica?: Record<string, unknown> | null;
}

function montar(c: Cenario = {}) {
  let n = 0;
  const f = fakeSupabase({
    enrollments: { data: c.matricula === undefined ? MATRICULA : c.matricula },
    pagamentos_agrupados_itens: { data: [] },
    charges: (metodos) => {
      if (metodos.includes("insert")) return c.inserts?.[n++] ?? {};
      if (metodos.includes("update")) return {};
      if (metodos.includes("maybeSingle")) return { data: c.unica ?? null };
      return { data: c.cobrancas ?? [PAGA] };
    },
  });
  const asaas = { receiveInCash: vi.fn().mockResolvedValue({}) };
  const ativar = vi.fn().mockResolvedValue(undefined);
  const run = async (meses: number, assinatura?: string) => {
    const previa = await montarPrevia(f.cliente, "m1", meses);
    return baixarMesesAntecipado(
      { enrollmentId: "m1", meses, forma: "cartao_credito", pagoEm: "2026-12-10", usuarioId: "u1", assinatura: assinatura ?? previa.assinatura },
      { supabase: f.cliente, asaas, ativar, agora: new Date("2026-12-10T18:00:00Z"), novoLote: () => "lote-1" },
    );
  };
  return { ...f, asaas, ativar, run };
}

describe("baixarMesesAntecipado", () => {
  it("meses_que_nao_existem_sao_registrados_como_pagos_sem_tocar_no_asaas", async () => {
    const t = montar();
    const r = await t.run(5);
    expect(r).toMatchObject({ lote: "lote-1", registradas: 5, encerradas: 0, jaPagas: 0, falhas: [] });
    const inserts = gravou(t.chamadas, "charges", "insert").map((i) => i.args[0] as Record<string, unknown>);
    expect(inserts.map((i) => i["due_date"])).toEqual(["2027-01-10", "2027-02-10", "2027-03-10", "2027-04-10", "2027-05-10"]);
    expect(inserts[0]).toMatchObject({
      student_id: "s1",
      enrollment_id: "m1",
      amount: 210,
      status: "pago",
      payment_method: "cartao_credito",
      paid_at: "2026-12-10T12:00:00-03:00",
      description: "Mensalidade 01/2027 - Kids",
      created_by: "u1",
    });
    expect(inserts[0]?.["payment_log"]).toMatchObject({ prepaid_external: true, lote: "lote-1", manual_receipt_by: "u1" });
    expect(t.asaas.receiveInCash).not.toHaveBeenCalled();
  });

  it("mes_em_aberto_passa_pela_baixa_manual_normal_encerra_no_asaas_e_ativa", async () => {
    const t = montar({
      cobrancas: [PAGA, { ...PAGA, id: "c1", due_date: "2027-01-10", status: "pendente" }],
      unica: { id: "c1", amount: 210, status: "pendente", asaas_payment_id: "pay_1" },
    });
    const r = await t.run(1);
    expect(r).toMatchObject({ encerradas: 1, registradas: 0, falhas: [] });
    expect(t.asaas.receiveInCash).toHaveBeenCalledWith("pay_1", { paymentDate: "2026-12-10", value: 210, notifyCustomer: false });
    expect(t.ativar).toHaveBeenCalledWith("c1");
    expect(gravou(t.chamadas, "charges", "insert")).toHaveLength(0);
  });

  it("falha_de_um_mes_nao_impede_os_outros_e_aparece_no_resultado", async () => {
    const t = montar({ inserts: [{ error: { message: "banco caiu" } }, {}, {}] });
    const r = await t.run(3);
    expect(r.registradas).toBe(2);
    expect(r.falhas).toEqual([{ dueDate: "2027-01-10", erro: "banco caiu" }]);
  });

  it("mes_criado_por_outro_ciclo_no_meio_do_caminho_nunca_duplica_ja_pago_conta_como_ja_pago", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const t = montar({ inserts: [{ error: { code: "23505", message: "dup" } }], unica: { id: "cx", status: "pago" } });
    const r = await t.run(1);
    expect(r).toMatchObject({ jaPagas: 1, registradas: 0, falhas: [] });
  });

  it("mes_criado_no_meio_do_caminho_ainda_em_aberto_e_encerrado_pela_baixa_manual", async () => {
    const t = montar({ inserts: [{ error: { code: "23505", message: "dup" } }], unica: { id: "c9", amount: 210, status: "pendente", asaas_payment_id: "pay_9" } });
    const r = await t.run(1);
    expect(r).toMatchObject({ encerradas: 1, falhas: [] });
    expect(t.asaas.receiveInCash).toHaveBeenCalledWith("pay_9", expect.anything());
  });

  it("recusa_se_os_meses_mudaram_desde_a_previa_e_nao_grava_nada", async () => {
    const t = montar();
    await expect(t.run(3, "2027-01-10:novo")).rejects.toThrow(/mudaram/);
    expect(gravou(t.chamadas, "charges", "insert")).toHaveLength(0);
    expect(t.asaas.receiveInCash).not.toHaveBeenCalled();
  });

  it("falha_do_asaas_num_mes_em_aberto_deixa_o_mes_como_estava_e_segue_para_o_proximo", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const t = montar({
      cobrancas: [PAGA, { ...PAGA, id: "c1", due_date: "2027-01-10", status: "pendente" }],
      unica: { id: "c1", amount: 210, status: "pendente", asaas_payment_id: "pay_1" },
    });
    t.asaas.receiveInCash.mockRejectedValue(new Error("fora do ar"));
    const r = await t.run(2);
    expect(r.encerradas).toBe(0);
    expect(r.falhas).toHaveLength(1);
    expect(r.falhas[0]?.erro).toMatch(/Falha ao encerrar a cobrança/);
    expect(r.registradas).toBe(1); // o mês seguinte (que não existia) segue
    expect(t.ativar).not.toHaveBeenCalled();
  });
});

describe("montarPrevia: o que nunca se baixa por aqui", () => {
  it("matricula_nao_ativa_ou_inexistente", async () => {
    await expect(montar({ matricula: { ...MATRICULA, status: "suspensa" } }).run(6)).rejects.toThrow(BaixaAntecipadaError);
    await expect(montar({ matricula: null }).run(6)).rejects.toThrow(/não encontrada/);
  });

  it.each([{ pix_automatic_status: "ativa" }, { pix_automatic_status: "aguardando" }, { pix_automatic_authorization_id: "auth1" }])("pix_automatico_%j", async (sobre) => {
    await expect(montar({ matricula: { ...MATRICULA, ...sobre } }).run(6)).rejects.toThrow(/Pix Automático/);
  });
});
