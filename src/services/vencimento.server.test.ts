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

interface Opcoes {
  escolhida?: Record<string, unknown>;
  matricula?: Record<string, unknown>;
  lista?: Record<string, unknown>[];
  /** Resposta do UPDATE em charges, por chamada (a 1ª é a mudança; a 2ª, se houver, é o desfazer). */
  updates?: { data?: unknown; error?: unknown }[];
  grupo?: string[];
  updatePayment?: any;
  buscarPagamento?: any;
  avisos?: { id: string; chave: string }[];
}

function montar(o: Opcoes = {}) {
  const escolhida = o.escolhida ?? LISTA[0]!;
  const lista = o.lista ?? LISTA;
  const asaas = {
    updatePayment: o.updatePayment ?? vi.fn().mockResolvedValue({}),
    ...(o.buscarPagamento ? { buscarPagamento: o.buscarPagamento } : {}),
  };
  let n = 0;
  const { cliente, chamadas } = fakeSupabase({
    charges: (m) => {
      if (m.includes("update")) {
        const r = o.updates?.[n++] ?? { data: [{ id: "x" }] };
        return r;
      }
      if (m.includes("maybeSingle")) return { data: escolhida };
      return { data: lista };
    },
    enrollments: { data: { id: "m1", due_day: 5, status: "ativa", end_date: null, pix_automatic_status: null, pix_automatic_authorization_id: null, ...(o.matricula ?? {}) } },
    pagamentos_agrupados_itens: { data: (o.grupo ?? []).map((id) => ({ charge_id: id })) },
    notificacoes: { data: o.avisos ?? [] },
    students: { data: { status: "ativo" } },
  });
  const saude = vi.fn().mockResolvedValue({ is_regular: true });
  return { chamadas, asaas, saude, d: { supabase: cliente, asaas, saude, hoje: "2026-12-04" } };
}

describe("alterarVencimento", () => {
  it("só esta: muda no banco e no Asaas, sem mexer no dia da matrícula", async () => {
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

  it("registra quem mudou e quando, no fim das observações (a marca do QR do Pix Automático segue no começo)", async () => {
    const { chamadas, d } = montar({ escolhida: cob("dez", "2026-12-05", { notes: "obs antiga" }), lista: [cob("dez", "2026-12-05", { notes: "obs antiga" }), ...LISTA.slice(1)] });
    await alterarVencimento({ chargeId: "dez", novaData: "2026-12-20", escopo: "so_esta", usuarioId: "abcdef12-0000" }, d);
    const notas = (gravou(chamadas, "charges", "update")[0]!.args[0] as { notes: string }).notes;
    expect(notas).toBe("obs antiga | Vencimento alterado de 05/12/2026 para 20/12/2026 em 04/12/2026 (admin abcdef12)");
  });

  it("esta e as futuras: muda o dia da matrícula e cada futura no seu mês", async () => {
    const { chamadas, asaas, d } = montar();
    const r = await alterarVencimento({ chargeId: "dez", novaData: "2026-12-20", escopo: "esta_e_futuras" }, d);
    expect(r.alteradas).toBe(3);
    expect(r.novoDia).toBe(20);
    expect(asaas.updatePayment.mock.calls.map((c: any[]) => c[1].dueDate)).toEqual(["2026-12-20", "2027-01-20", "2027-02-20"]);
    expect(gravou(chamadas, "enrollments", "update")[0]!.args[0]).toEqual({ due_day: 20 });
  });

  it("renova os avisos: apaga os não enviados e libera a chave dos já enviados para a régua gerar de novo", async () => {
    const { chamadas, d } = montar({ avisos: [{ id: "n1", chave: "vencimento:dez:0:g1:whatsapp" }] });
    await alterarVencimento({ chargeId: "dez", novaData: "2026-12-20", escopo: "so_esta" }, d);
    expect(gravou(chamadas, "notificacoes", "delete")).toHaveLength(1);
    const ups = gravou(chamadas, "notificacoes", "update");
    expect(ups).toHaveLength(1);
    expect((ups[0]!.args[0] as { chave: string }).chave).toMatch(/^vencimento:dez:0:g1:whatsapp#antes-2026-12-05-\d+$/);
  });

  it("o banco é gravado ANTES do Asaas; Asaas recusa → o banco volta ao que era e o erro sobe", async () => {
    const updatePayment = vi.fn().mockRejectedValue(new Error("Asaas API error: 400"));
    const { chamadas, d } = montar({ updatePayment });
    await expect(alterarVencimento({ chargeId: "dez", novaData: "2026-12-20", escopo: "esta_e_futuras" }, d)).rejects.toThrow(/Asaas/);
    const ups = gravou(chamadas, "charges", "update");
    expect(ups).toHaveLength(2);
    expect(ups[0]!.args[0]).toMatchObject({ due_date: "2026-12-20" });
    expect(ups[1]!.args[0]).toMatchObject({ due_date: "2026-12-05", status: "pendente" });
    expect(gravou(chamadas, "enrollments", "update")).toHaveLength(0);
    expect(gravou(chamadas, "notificacoes", "delete")).toHaveLength(0);
  });

  it("vencida cujo Asaas recusa volta a vencida no banco (não fica pendente por engano)", async () => {
    const vencida = cob("dez", "2026-12-01", { status: "vencido" });
    const updatePayment = vi.fn().mockRejectedValue(new Error("Asaas API error: 400"));
    const { chamadas, d } = montar({ escolhida: vencida, lista: [vencida, ...LISTA.slice(1)], updatePayment });
    await expect(alterarVencimento({ chargeId: "dez", novaData: "2026-12-20", escopo: "so_esta" }, d)).rejects.toThrow();
    const ups = gravou(chamadas, "charges", "update");
    expect(ups[0]!.args[0]).toMatchObject({ due_date: "2026-12-20", status: "pendente" });
    expect(ups[1]!.args[0]).toMatchObject({ due_date: "2026-12-01", status: "vencido" });
  });

  it("tempo esgotado no Asaas, mas a data JÁ foi aplicada lá: mantém (não desfaz) e segue", async () => {
    const updatePayment = vi.fn().mockRejectedValue(new Error("The operation was aborted due to timeout"));
    const buscarPagamento = vi.fn().mockResolvedValue({ dueDate: "2026-12-20" });
    const { chamadas, d } = montar({ updatePayment, buscarPagamento });
    const r = await alterarVencimento({ chargeId: "dez", novaData: "2026-12-20", escopo: "so_esta" }, d);
    expect(r.alteradas).toBe(1);
    expect(gravou(chamadas, "charges", "update")).toHaveLength(1);
  });

  it("não consegue nem desfazer no banco: avisa a divergência com o id da cobrança", async () => {
    const updatePayment = vi.fn().mockRejectedValue(new Error("Asaas API error: 500"));
    const { d } = montar({ updatePayment, updates: [{ data: [{ id: "x" }] }, { error: { message: "conexão" } }] });
    await expect(alterarVencimento({ chargeId: "dez", novaData: "2026-12-20", escopo: "so_esta" }, d)).rejects.toThrow(/não conseguiu voltar atrás \(cobrança dez\)/);
  });

  it("banco recusa (data repetida): o Asaas nem é chamado", async () => {
    const { asaas, d } = montar({ updates: [{ error: { code: "23505", message: "dup" } }] });
    await expect(alterarVencimento({ chargeId: "dez", novaData: "2026-12-20", escopo: "so_esta" }, d)).rejects.toThrow(/outra mensalidade/);
    expect(asaas.updatePayment).not.toHaveBeenCalled();
  });

  it("cobrança paga/cancelada no meio do caminho (0 linhas gravadas): erro claro, Asaas intacto", async () => {
    const { asaas, d } = montar({ updates: [{ data: [] }] });
    await expect(alterarVencimento({ chargeId: "dez", novaData: "2026-12-20", escopo: "so_esta" }, d)).rejects.toThrow(/mudou de situação/);
    expect(asaas.updatePayment).not.toHaveBeenCalled();
  });

  it("falha numa futura não desfaz a escolhida nem as outras: aparece em falhas", async () => {
    const updatePayment = vi.fn().mockResolvedValueOnce({}).mockRejectedValueOnce(new Error("Asaas API error: 500")).mockResolvedValueOnce({});
    const { d } = montar({ updatePayment });
    const r = await alterarVencimento({ chargeId: "dez", novaData: "2026-12-20", escopo: "esta_e_futuras" }, d);
    expect(r.alteradas).toBe(2);
    expect(r.falhas).toHaveLength(1);
    expect(r.falhas[0]).toContain("2027-01-05");
  });

  it("recusa Pix Automático (qualquer autorização ligada) sem tocar em nada", async () => {
    for (const matricula of [
      { pix_automatic_status: "ativa", pix_automatic_authorization_id: "aut1" },
      { pix_automatic_status: null, pix_automatic_authorization_id: "aut1" },
      { pix_automatic_status: "aguardando", pix_automatic_authorization_id: null },
    ]) {
      const { asaas, chamadas, d } = montar({ matricula });
      await expect(alterarVencimento({ chargeId: "dez", novaData: "2026-12-20", escopo: "so_esta" }, d)).rejects.toThrow(/Pix Automático/);
      expect(asaas.updatePayment).not.toHaveBeenCalled();
      expect(gravou(chamadas, "charges", "update")).toHaveLength(0);
    }
  });

  it("recusa matrícula que não está ativa (1ª cobrança da entrada)", async () => {
    const { asaas, d } = montar({ matricula: { status: "pendente" } });
    await expect(alterarVencimento({ chargeId: "dez", novaData: "2026-12-20", escopo: "so_esta" }, d)).rejects.toThrow(/matrícula ativa/);
    expect(asaas.updatePayment).not.toHaveBeenCalled();
  });

  it("respeita o fim do contrato: escolhida depois dele é recusada; futura depois dele é pulada", async () => {
    const { asaas, d } = montar({ matricula: { end_date: "2026-12-15" } });
    await expect(alterarVencimento({ chargeId: "dez", novaData: "2026-12-20", escopo: "so_esta" }, d)).rejects.toThrow(/fim do contrato/);
    expect(asaas.updatePayment).not.toHaveBeenCalled();
    const outra = montar({ matricula: { end_date: "2027-01-10" } });
    const r = await alterarVencimento({ chargeId: "dez", novaData: "2026-12-08", escopo: "esta_e_futuras" }, outra.d);
    expect(r.alteradas).toBe(2); // dez e jan (08/01 ≤ 10/01); fev (08/02) passa do fim
    expect(r.puladas.map((p) => p.due_date)).toEqual(["2027-02-05"]);
  });

  it("recusa cobrança em PIX único aberto e mudança de mês", async () => {
    const { asaas, d } = montar({ grupo: ["dez"] });
    await expect(alterarVencimento({ chargeId: "dez", novaData: "2026-12-20", escopo: "so_esta" }, d)).rejects.toThrow(/PIX único/);
    const outro = montar();
    await expect(alterarVencimento({ chargeId: "dez", novaData: "2027-01-03", escopo: "so_esta" }, outro.d)).rejects.toThrow(/mesmo mês/);
    expect(asaas.updatePayment).not.toHaveBeenCalled();
    expect(outro.asaas.updatePayment).not.toHaveBeenCalled();
  });

  it("vencida que ganha prazo volta a pendente", async () => {
    const vencida = cob("dez", "2026-12-01", { status: "vencido" });
    const { chamadas, d } = montar({ escolhida: vencida, lista: [vencida, ...LISTA.slice(1)] });
    await alterarVencimento({ chargeId: "dez", novaData: "2026-12-20", escopo: "so_esta" }, d);
    expect(gravou(chamadas, "charges", "update")[0]!.args[0]).toMatchObject({ status: "pendente", due_date: "2026-12-20" });
  });
});
