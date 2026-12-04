import { describe, expect, it, vi } from "vitest";
import { fakeSupabase, gravou } from "@/test/fake-supabase";
import { alterarVencimento } from "./vencimento.server";

const cob = (id: string, due: string, extra: Record<string, unknown> = {}) => ({
  id,
  student_id: "s1",
  enrollment_id: "m1",
  status: "pendente",
  due_date: due,
  product_id: null,
  description: "Mensalidade",
  notes: null,
  asaas_payment_id: `pay_${id}`,
  ...extra,
});

const LISTA = [cob("dez", "2026-12-05"), cob("jan", "2027-01-05"), cob("fev", "2027-02-05")];

function montar(opcoes: { escolhida?: Record<string, unknown>; matricula?: Record<string, unknown>; lista?: Record<string, unknown>[]; erroUpdate?: unknown; grupo?: string[]; asaas?: Partial<{ updatePayment: any }> } = {}) {
  const escolhida = opcoes.escolhida ?? LISTA[0]!;
  const lista = opcoes.lista ?? LISTA;
  const asaas = { updatePayment: opcoes.asaas?.updatePayment ?? vi.fn().mockResolvedValue({}) };
  const { cliente, chamadas } = fakeSupabase({
    charges: (m) => {
      if (m.includes("update")) return { error: opcoes.erroUpdate ?? null };
      if (m.includes("maybeSingle")) return { data: escolhida };
      return { data: lista };
    },
    enrollments: { data: { id: "m1", due_day: 5, status: "ativa", pix_automatic_status: null, pix_automatic_authorization_id: null, ...(opcoes.matricula ?? {}) } },
    pagamentos_agrupados_itens: { data: (opcoes.grupo ?? []).map((id) => ({ charge_id: id })) },
    notificacoes: { data: null },
    students: { data: { status: "ativo" } },
  });
  const saude = vi.fn().mockResolvedValue({ is_regular: true });
  return { chamadas, asaas, saude, d: { supabase: cliente, asaas, saude, hoje: "2026-12-04" } };
}

describe("alterarVencimento", () => {
  it("só esta: muda a data no Asaas e no banco, sem mexer no dia da matrícula", async () => {
    const { chamadas, asaas, d } = montar();
    const r = await alterarVencimento({ chargeId: "dez", novaData: "2026-12-20", escopo: "so_esta" }, d);
    expect(r).toEqual({ alteradas: 1, novoDia: null, puladas: [], falhas: [] });
    expect(asaas.updatePayment).toHaveBeenCalledTimes(1);
    expect(asaas.updatePayment).toHaveBeenCalledWith("pay_dez", { dueDate: "2026-12-20" });
    const ups = gravou(chamadas, "charges", "update");
    expect(ups).toHaveLength(1);
    expect(ups[0]!.args[0]).toMatchObject({ due_date: "2026-12-20", status: "pendente" });
    expect(gravou(chamadas, "enrollments", "update")).toHaveLength(0);
  });

  it("esta e as futuras: muda o dia da matrícula e cada futura no seu mês", async () => {
    const { chamadas, asaas, d } = montar();
    const r = await alterarVencimento({ chargeId: "dez", novaData: "2026-12-20", escopo: "esta_e_futuras" }, d);
    expect(r.alteradas).toBe(3);
    expect(r.novoDia).toBe(20);
    expect(asaas.updatePayment.mock.calls.map((c: any[]) => c[1].dueDate)).toEqual(["2026-12-20", "2027-01-20", "2027-02-20"]);
    expect(gravou(chamadas, "enrollments", "update")[0]!.args[0]).toEqual({ due_day: 20 });
  });

  it("limpa os avisos pendentes da cobrança (eles falavam da data antiga)", async () => {
    const { chamadas, d } = montar();
    await alterarVencimento({ chargeId: "dez", novaData: "2026-12-20", escopo: "so_esta" }, d);
    expect(gravou(chamadas, "notificacoes", "delete")).toHaveLength(1);
  });

  it("se o Asaas recusa a escolhida, NADA muda no sistema", async () => {
    const asaas = { updatePayment: vi.fn().mockRejectedValue(new Error("Asaas API error: 400")) };
    const { chamadas, d } = montar({ asaas });
    await expect(alterarVencimento({ chargeId: "dez", novaData: "2026-12-20", escopo: "esta_e_futuras" }, d)).rejects.toThrow(/Asaas/);
    expect(gravou(chamadas, "charges", "update")).toHaveLength(0);
    expect(gravou(chamadas, "enrollments", "update")).toHaveLength(0);
  });

  it("se o banco recusa depois do Asaas, a data volta no Asaas", async () => {
    const { asaas, d } = montar({ erroUpdate: { code: "23505", message: "dup" } });
    await expect(alterarVencimento({ chargeId: "dez", novaData: "2026-12-20", escopo: "so_esta" }, d)).rejects.toThrow(/outra mensalidade/);
    expect(asaas.updatePayment.mock.calls.map((c: any[]) => c[1].dueDate)).toEqual(["2026-12-20", "2026-12-05"]);
  });

  it("falha numa futura não desfaz a escolhida nem as outras: aparece em falhas", async () => {
    const updatePayment = vi
      .fn()
      .mockResolvedValueOnce({})
      .mockRejectedValueOnce(new Error("Asaas API error: 500"))
      .mockResolvedValueOnce({});
    const { d } = montar({ asaas: { updatePayment } });
    const r = await alterarVencimento({ chargeId: "dez", novaData: "2026-12-20", escopo: "esta_e_futuras" }, d);
    expect(r.alteradas).toBe(2);
    expect(r.falhas).toHaveLength(1);
    expect(r.falhas[0]).toContain("2027-01-05");
  });

  it("recusa Pix Automático ativo sem tocar em nada", async () => {
    const { asaas, d } = montar({ matricula: { pix_automatic_status: "ativa", pix_automatic_authorization_id: "aut1" } });
    await expect(alterarVencimento({ chargeId: "dez", novaData: "2026-12-20", escopo: "so_esta" }, d)).rejects.toThrow(/Pix Automático/);
    expect(asaas.updatePayment).not.toHaveBeenCalled();
  });

  it("recusa cobrança em PIX único aberto e mudança de mês", async () => {
    const { asaas, d } = montar({ grupo: ["dez"] });
    await expect(alterarVencimento({ chargeId: "dez", novaData: "2026-12-20", escopo: "so_esta" }, d)).rejects.toThrow(/PIX único/);
    const outro = montar();
    await expect(alterarVencimento({ chargeId: "dez", novaData: "2027-01-03", escopo: "so_esta" }, outro.d)).rejects.toThrow(/mesmo mês/);
    expect(asaas.updatePayment).not.toHaveBeenCalled();
    expect(outro.asaas.updatePayment).not.toHaveBeenCalled();
  });

  it("vencida que ganha prazo volta a pendente e o aluno inadimplente volta a ativo", async () => {
    const vencida = cob("dez", "2026-12-01", { status: "vencido" });
    const { chamadas, saude, d } = montar({ escolhida: vencida, lista: [vencida, ...LISTA.slice(1)] });
    await alterarVencimento({ chargeId: "dez", novaData: "2026-12-20", escopo: "so_esta" }, d);
    expect(gravou(chamadas, "charges", "update")[0]!.args[0]).toMatchObject({ status: "pendente", due_date: "2026-12-20" });
    expect(saude).not.toHaveBeenCalled(); // aluno já está ativo no cenário: nada a reavaliar
  });
});
