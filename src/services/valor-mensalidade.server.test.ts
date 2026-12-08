import { describe, expect, it, vi } from "vitest";
import { fakeSupabase, gravou } from "@/test/fake-supabase";
import { alterarValorDaMensalidade } from "./valor-mensalidade.server";

const cob = (id: string, due: string, extra: Record<string, unknown> = {}) => ({
  id,
  status: "pendente",
  due_date: due,
  amount: 130,
  product_id: null,
  description: "Mensalidade",
  notes: null,
  asaas_payment_id: `pay_${id}`,
  ...extra,
});
const LISTA = [cob("dez", "2026-12-05"), cob("jan", "2027-01-05"), cob("fev", "2027-02-05")];

interface Op {
  lista?: Record<string, unknown>[];
  matricula?: Record<string, unknown>;
  updatesCharges?: { data?: unknown; error?: unknown }[];
  enrollmentsUpdate?: { data?: unknown; error?: unknown };
  grupo?: string[];
  updatePayment?: any;
  buscarPagamento?: any;
  getPixQrCode?: any;
  /** O update que desfaz (sem select e com dois eq) falha. */
  erroNaVolta?: boolean;
}

function montar(o: Op = {}) {
  const asaas = {
    updatePayment: o.updatePayment ?? vi.fn().mockResolvedValue({}),
    ...(o.buscarPagamento ? { buscarPagamento: o.buscarPagamento } : {}),
    getPixQrCode: o.getPixQrCode ?? vi.fn().mockResolvedValue({ payload: "000201", encodedImage: "img" }),
  };
  let n = 0;
  const { cliente, chamadas } = fakeSupabase({
    charges: (m) => {
      if (m.includes("update")) {
        // update de valor (tem .select) usa a fila; o de QR/volta não tem select.
        if (m.includes("select")) return o.updatesCharges?.[n++] ?? { data: [{ id: "x" }] };
        if (o.erroNaVolta && m.filter((x) => x === "eq").length === 2) return { error: { message: "db fora" } };
        return { data: null };
      }
      return { data: o.lista ?? LISTA };
    },
    enrollments: (m) => {
      if (m.includes("update")) return o.enrollmentsUpdate ?? { data: [{ id: "m1" }] };
      return { data: { id: "m1", status: "ativa", monthly_amount: 130, pix_automatic_status: null, pix_automatic_authorization_id: null, ...(o.matricula ?? {}) } };
    },
    pagamentos_agrupados_itens: { data: (o.grupo ?? []).map((id) => ({ charge_id: id })) },
    mensalidade_valor_historico: { data: null },
  });
  return { chamadas, asaas, d: { supabase: cliente, asaas, hoje: "2026-12-08" } };
}
const pedido = (extra: Record<string, unknown> = {}) => ({ enrollmentId: "m1", chargeId: "dez", novoValor: 90, escopo: "so_esta" as const, motivo: "acordo com o responsável", usuarioId: "abcdef12-0000", ...extra });

describe("alterarValorDaMensalidade", () => {
  it("só esta: banco + Asaas na mesma cobrança, matrícula intacta", async () => {
    const { chamadas, asaas, d } = montar();
    const r = await alterarValorDaMensalidade(pedido(), d);
    expect(r).toMatchObject({ alteradas: 1, valorAntigo: 130, valorNovo: 90, matriculaAtualizada: false, falhas: [] });
    expect(asaas.updatePayment).toHaveBeenCalledTimes(1);
    expect(asaas.updatePayment).toHaveBeenCalledWith("pay_dez", { value: 90 });
    const ups = gravou(chamadas, "charges", "update");
    expect(ups[0]!.args[0]).toMatchObject({ amount: 90 });
    expect((ups[0]!.args[0] as { notes: string }).notes).toContain("Valor alterado de R$ 130,00 para R$ 90,00 em 08/12/2026 (admin abcdef12)");
    expect(gravou(chamadas, "enrollments", "update")).toHaveLength(0);
  });

  it("a gravação no banco exige o valor lido E cobrança em aberto (trava otimista)", async () => {
    const { chamadas, d } = montar();
    await alterarValorDaMensalidade(pedido(), d);
    const eqs = chamadas.filter((c) => c.tabela === "charges" && c.metodo === "eq").map((c) => c.args);
    expect(eqs).toContainEqual(["amount", 130]);
    expect(chamadas.some((c) => c.tabela === "charges" && c.metodo === "in" && JSON.stringify(c.args) === JSON.stringify(["status", ["pendente", "vencido"]]))).toBe(true);
  });

  it("esta e futuras: muda as 3, o valor da matrícula e zera o desconto antigo", async () => {
    const { chamadas, asaas, d } = montar();
    const r = await alterarValorDaMensalidade(pedido({ escopo: "esta_e_futuras" }), d);
    expect(r.alteradas).toBe(3);
    expect(r.matriculaAtualizada).toBe(true);
    expect(asaas.updatePayment.mock.calls.map((c: any[]) => c[0])).toEqual(["pay_dez", "pay_jan", "pay_fev"]);
    const ups = gravou(chamadas, "enrollments", "update");
    expect(ups[0]!.args[0]).toEqual({ monthly_amount: 90 });
    expect(ups[1]!.args[0]).toMatchObject({ desconto_mensal: 0 });
  });

  it("Asaas recusa a escolhida: o banco volta e o erro sobe; nada mais é tocado", async () => {
    const updatePayment = vi.fn().mockRejectedValue(new Error("Asaas API error: 400"));
    const { chamadas, d } = montar({ updatePayment });
    await expect(alterarValorDaMensalidade(pedido({ escopo: "esta_e_futuras" }), d)).rejects.toThrow(/Asaas/);
    const ups = gravou(chamadas, "charges", "update");
    expect(ups).toHaveLength(2);
    expect(ups[0]!.args[0]).toMatchObject({ amount: 90 });
    expect(ups[1]!.args[0]).toMatchObject({ amount: 130, notes: null });
    expect(gravou(chamadas, "enrollments", "update")).toHaveLength(0);
  });

  it("tempo esgotado, mas o Asaas JÁ aplicou o valor: mantém e segue", async () => {
    const updatePayment = vi.fn().mockRejectedValue(new Error("timeout"));
    const buscarPagamento = vi.fn().mockResolvedValue({ value: 90 });
    const { chamadas, d } = montar({ updatePayment, buscarPagamento });
    const r = await alterarValorDaMensalidade(pedido(), d);
    expect(r.alteradas).toBe(1);
    expect(gravou(chamadas, "charges", "update").every((u) => (u.args[0] as { amount?: number }).amount !== 130)).toBe(true);
  });

  it("Asaas recusou e o banco não consegue voltar: avisa a DIVERGÊNCIA com o id da cobrança", async () => {
    const updatePayment = vi.fn().mockRejectedValue(new Error("Asaas API error: 400"));
    const { d } = montar({ updatePayment, erroNaVolta: true });
    await expect(alterarValorDaMensalidade(pedido(), d)).rejects.toThrow(/Atenção.*dez/s);
  });

  it("cobrança mudou no meio (zero linhas): nada vai ao Asaas", async () => {
    const { asaas, d } = montar({ updatesCharges: [{ data: [] }] });
    await expect(alterarValorDaMensalidade(pedido(), d)).rejects.toThrow(/mudou/);
    expect(asaas.updatePayment).not.toHaveBeenCalled();
  });

  it("falha numa futura NÃO desfaz as outras: volta em falhas", async () => {
    const updatePayment = vi.fn().mockResolvedValueOnce({}).mockRejectedValueOnce(new Error("Asaas API error: 400")).mockResolvedValueOnce({});
    const { d } = montar({ updatePayment });
    const r = await alterarValorDaMensalidade(pedido({ escopo: "esta_e_futuras" }), d);
    expect(r.alteradas).toBe(2);
    expect(r.falhas).toHaveLength(1);
    expect(r.falhas[0]).toContain("2027-01-05");
  });

  it("matrícula mudou de valor no meio: a escolhida muda, a matrícula não, e avisa", async () => {
    const { d } = montar({ enrollmentsUpdate: { data: [] } });
    const r = await alterarValorDaMensalidade(pedido({ escopo: "esta_e_futuras" }), d);
    expect(r.matriculaAtualizada).toBe(false);
    expect(r.falhas.join(" ")).toMatch(/valor da matrícula/);
  });

  it("recusa: Pix Automático, matrícula inativa, motivo curto, id de outra matrícula, nada a mudar", async () => {
    await expect(alterarValorDaMensalidade(pedido(), montar({ matricula: { pix_automatic_status: "ativa" } }).d)).rejects.toThrow(/Pix Automático/);
    await expect(alterarValorDaMensalidade(pedido(), montar({ matricula: { pix_automatic_authorization_id: "a1" } }).d)).rejects.toThrow(/Pix Automático/);
    await expect(alterarValorDaMensalidade(pedido(), montar({ matricula: { status: "suspensa" } }).d)).rejects.toThrow(/ativa/);
    await expect(alterarValorDaMensalidade(pedido({ motivo: "  ok " }), montar().d)).rejects.toThrow(/motivo/);
    await expect(alterarValorDaMensalidade(pedido({ chargeId: "de-outra" }), montar().d)).rejects.toThrow(/não é desta matrícula/);
    await expect(alterarValorDaMensalidade(pedido({ novoValor: 130 }), montar().d)).rejects.toThrow(/Nada a mudar/);
    await expect(alterarValorDaMensalidade(pedido({ novoValor: 1 }), montar().d)).rejects.toThrow(/menor/);
  });

  it("PIX único aberto: a mensalidade dentro dele é recusada como escolhida e pulada como futura", async () => {
    await expect(alterarValorDaMensalidade(pedido(), montar({ grupo: ["dez"] }).d)).rejects.toThrow(/PIX único/);
    const r = await alterarValorDaMensalidade(pedido({ escopo: "esta_e_futuras" }), montar({ grupo: ["jan"] }).d);
    expect(r.alteradas).toBe(2);
    expect(r.puladas).toHaveLength(1);
  });

  it("sem chargeId: usa a primeira mensalidade em aberto como a atual", async () => {
    const { asaas, d } = montar();
    await alterarValorDaMensalidade(pedido({ chargeId: undefined }), d);
    expect(asaas.updatePayment).toHaveBeenCalledWith("pay_dez", { value: 90 });
  });

  it("sem nenhuma em aberto, 'todas as próximas' muda só a matrícula", async () => {
    const { asaas, d } = montar({ lista: [] });
    const r = await alterarValorDaMensalidade(pedido({ chargeId: undefined, escopo: "esta_e_futuras" }), d);
    expect(r).toMatchObject({ alteradas: 0, matriculaAtualizada: true });
    expect(asaas.updatePayment).not.toHaveBeenCalled();
  });

  it("falha ao atualizar o QR Code não desfaz o valor: vira aviso", async () => {
    const getPixQrCode = vi.fn().mockRejectedValue(new Error("boom"));
    const { d } = montar({ getPixQrCode });
    const r = await alterarValorDaMensalidade(pedido(), d);
    expect(r.alteradas).toBe(1);
    expect(r.falhas[0]).toMatch(/QR Code/);
  });
});
