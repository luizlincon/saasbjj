import { describe, expect, it, vi } from "vitest";
import { fakeSupabase, gravou } from "@/test/fake-supabase";
import { cancelarCobrancas } from "./cobranca-cancelar.server";

const aberta = (id: string, due: string, extra: Record<string, unknown> = {}) => ({
  id,
  student_id: "s1",
  enrollment_id: "m1",
  status: "pendente",
  due_date: due,
  amount: 110,
  asaas_payment_id: `pay_${id}`,
  notes: null,
  product_id: null,
  ...extra,
});

const deps = (respostas: Record<string, any>, asaas = { deletePayment: vi.fn().mockResolvedValue({}) }) => {
  const { cliente, chamadas } = fakeSupabase(respostas);
  return { cliente, chamadas, asaas, d: { supabase: cliente, asaas, saude: vi.fn().mockResolvedValue({ is_regular: true }), hoje: "2026-11-14" } };
};

describe("cancelarCobrancas", () => {
  it("cancela no Asaas e no sistema, com motivo registrado", async () => {
    const { chamadas, asaas, d } = deps({
      charges: { data: aberta("c1", "2026-11-10", { status: "vencido" }) },
      pagamentos_agrupados_itens: { data: [] },
      students: { data: { status: "ativo" } },
    });
    const r = await cancelarCobrancas({ chargeId: "c1", ateAsSeguintes: false, motivo: "aluno saiu", usuarioId: "u1" }, d);
    expect(r).toEqual({ canceladas: 1, valor: 110, falhas: [] });
    expect(asaas.deletePayment).toHaveBeenCalledWith("pay_c1");
    const up = gravou(chamadas, "charges", "update")[0]!.args[0] as { status: string; notes: string };
    expect(up.status).toBe("cancelado");
    expect(up.notes).toContain("aluno saiu");
  });

  it("paga ou já cancelada não se cancela", async () => {
    const { asaas, d } = deps({ charges: { data: aberta("c1", "2026-11-10", { status: "pago" }) } });
    await expect(cancelarCobrancas({ chargeId: "c1", ateAsSeguintes: false, usuarioId: "u1" }, d)).rejects.toThrow(/em aberto/);
    expect(asaas.deletePayment).not.toHaveBeenCalled();
  });

  it("se o Asaas falha, a cobrança NÃO vira cancelada no sistema", async () => {
    const asaas = { deletePayment: vi.fn().mockRejectedValue(new Error("Asaas API error: 500")) };
    const { chamadas, d } = deps({ charges: { data: aberta("c1", "2026-11-10") }, pagamentos_agrupados_itens: { data: [] } }, asaas);
    const r = await cancelarCobrancas({ chargeId: "c1", ateAsSeguintes: false, usuarioId: "u1" }, d);
    expect(r.canceladas).toBe(0);
    expect(r.falhas).toHaveLength(1);
    expect(gravou(chamadas, "charges", "update")).toHaveLength(0);
  });

  it("cobrança que o Asaas já não conhece (404) é cancelada no sistema mesmo assim", async () => {
    const asaas = { deletePayment: vi.fn().mockRejectedValue(new Error("Asaas API error: 404 {}")) };
    const { d } = deps({ charges: { data: aberta("c1", "2026-11-10") }, pagamentos_agrupados_itens: { data: [] }, students: { data: { status: "ativo" } } }, asaas);
    const r = await cancelarCobrancas({ chargeId: "c1", ateAsSeguintes: false, usuarioId: "u1" }, d);
    expect(r.canceladas).toBe(1);
  });

  it("cobrança dentro de PIX único aberto é recusada sem tocar no Asaas", async () => {
    const { asaas, d } = deps({ charges: { data: aberta("c1", "2026-11-10") }, pagamentos_agrupados_itens: { data: [{ charge_id: "c1" }] } });
    await expect(cancelarCobrancas({ chargeId: "c1", ateAsSeguintes: false, usuarioId: "u1" }, d)).rejects.toThrow(/PIX único/);
    expect(asaas.deletePayment).not.toHaveBeenCalled();
  });

  it("esta e as seguintes: cancela todas as em aberto da lista", async () => {
    const { asaas, d } = deps({
      charges: { data: [aberta("c1", "2026-12-10"), aberta("c2", "2027-01-10"), aberta("c3", "2027-02-10")] },
      pagamentos_agrupados_itens: { data: [] },
      students: { data: { status: "ativo" } },
    });
    // fakeSupabase devolve a mesma lista para a leitura da cobrança inicial: ela precisa ser um objeto, então usa função.
    const { cliente } = fakeSupabase({
      charges: (m) => (m.includes("update") ? {} : m.includes("maybeSingle") ? { data: aberta("c1", "2026-12-10") } : { data: [aberta("c1", "2026-12-10"), aberta("c2", "2027-01-10"), aberta("c3", "2027-02-10")] }),
      pagamentos_agrupados_itens: { data: [] },
      students: { data: { status: "ativo" } },
    });
    const r = await cancelarCobrancas({ chargeId: "c1", ateAsSeguintes: true, usuarioId: "u1" }, { ...d, supabase: cliente });
    expect(r.canceladas).toBe(3);
    expect(r.valor).toBe(330);
    expect(asaas.deletePayment).toHaveBeenCalledTimes(3);
  });

  it("aluno inadimplente só por esta cobrança volta a ativo", async () => {
    const { chamadas, d } = deps({
      charges: { data: aberta("c1", "2026-11-10", { status: "vencido" }) },
      pagamentos_agrupados_itens: { data: [] },
      students: { data: { status: "inadimplente" } },
    });
    await cancelarCobrancas({ chargeId: "c1", ateAsSeguintes: false, usuarioId: "u1" }, d);
    expect(gravou(chamadas, "students", "update")[0]!.args[0]).toEqual({ status: "ativo" });
  });
});
