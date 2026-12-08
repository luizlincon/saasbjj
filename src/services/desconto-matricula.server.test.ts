import { describe, expect, it, vi } from "vitest";
import { fakeSupabase } from "@/test/fake-supabase";
import { aplicarDesconto, DescontoError, lerDescontoDaMatricula } from "./desconto-matricula.server";

const linha = (o: Record<string, unknown> = {}) => ({ id: "M1", status: "ativa", monthly_amount: 200, desconto_mensal: 0, desconto_motivo: null, desconto_em: null, ...o });
const pedido = { ator: "adm", matriculaId: "M1", modo: "valor" as const, quantia: 50, motivo: " irmão ", recriarEmAberto: true };
const asaas = { deletePayment: vi.fn(async () => ({})) };

/** `enrollments`: leitura devolve a linha; `update` devolve o que foi gravado (ou nada, simulando valor alterado por outro). */
const fakeMatricula = (l: Record<string, unknown>, gravou = true, cobrancas: unknown[] = []) =>
  fakeSupabase({
    enrollments: (m) => (m.includes("update") ? { data: gravou ? [{ id: "M1" }] : [] } : { data: l }),
    charges: (m) => (m.includes("delete") ? { data: null } : { data: cobrancas }),
  });

/** 1ª leitura (colunas de sempre) responde; 2ª (colunas do desconto) dá "coluna inexistente", como no banco sem a migration. */
const semColuna = () => {
  let leituras = 0;
  return () => (++leituras === 1 ? { data: linha() } : { error: { code: "42703" } });
};

describe("aplicarDesconto", () => {
  it("grava o valor cobrado, o desconto, quem e o motivo (sem espaços sobrando), travando pelo valor lido", async () => {
    const f = fakeMatricula(linha());
    const r = await aplicarDesconto(f.cliente, asaas, { ...pedido, recriarEmAberto: false });
    expect(r).toMatchObject({ cheio: 200, desconto: 50, novoMensal: 150, cobrancasRecriadas: 0 });
    const up = f.chamadas.find((c) => c.tabela === "enrollments" && c.metodo === "update")!.args[0] as Record<string, unknown>;
    expect(up).toMatchObject({ monthly_amount: 150, desconto_mensal: 50, desconto_motivo: "irmão", desconto_por: "adm" });
    const eqs = f.chamadas.filter((c) => c.tabela === "enrollments" && c.metodo === "eq").map((c) => c.args);
    expect(eqs).toContainEqual(["monthly_amount", 200]);
  });
  it("desconto novo substitui o atual sobre o valor cheio", async () => {
    const f = fakeMatricula(linha({ monthly_amount: 150, desconto_mensal: 50 }));
    const r = await aplicarDesconto(f.cliente, asaas, { ...pedido, modo: "percentual", quantia: 10, recriarEmAberto: false });
    expect(r).toMatchObject({ cheio: 200, desconto: 20, novoMensal: 180 });
  });
  it("abaixo do piso, valor negativo e status inválido são recusados sem gravar", async () => {
    for (const [l, p] of [
      [linha(), { quantia: 199 }],
      [linha(), { quantia: -5 }],
      [linha({ status: "cancelada" }), {}],
    ] as const) {
      const f = fakeMatricula(l);
      await expect(aplicarDesconto(f.cliente, asaas, { ...pedido, ...p })).rejects.toBeInstanceOf(DescontoError);
      expect(f.chamadas.some((c) => c.metodo === "update")).toBe(false);
    }
  });
  it("valor alterado por outra pessoa no meio: não grava e avisa", async () => {
    const f = fakeMatricula(linha(), false);
    await expect(aplicarDesconto(f.cliente, asaas, pedido)).rejects.toThrow(/mudou/);
  });
  it("sem a migration (coluna ausente) avisa e não grava", async () => {
    const f = fakeSupabase({ enrollments: semColuna() });
    await expect(aplicarDesconto(f.cliente, asaas, pedido)).rejects.toThrow(/migration/i);
  });
  it("matrícula ativa com recriar: apaga só a mensalidade em aberto futura (taxa e produto ficam)", async () => {
    asaas.deletePayment.mockClear();
    const hoje = new Date().toISOString().slice(0, 10);
    const futuro = "2999-01-01";
    const f = fakeMatricula(linha(), true, [
      { id: "c1", status: "pendente", due_date: futuro, description: "Mensalidade", asaas_payment_id: "pay_1", product_id: null },
      { id: "c2", status: "pendente", due_date: futuro, description: "Taxa de matrícula", asaas_payment_id: "pay_2", product_id: null },
      { id: "c3", status: "pendente", due_date: futuro, description: "Produto", asaas_payment_id: "pay_3", product_id: "P" },
    ]);
    const r = await aplicarDesconto(f.cliente, asaas, pedido);
    expect(hoje).toBeTruthy();
    expect(r.cobrancasRecriadas).toBeGreaterThanOrEqual(1);
    expect(asaas.deletePayment).toHaveBeenCalledWith("pay_1");
    expect(asaas.deletePayment).not.toHaveBeenCalledWith("pay_3");
  });
  it("matrícula pendente nunca apaga cobrança (não há gerador para recriar)", async () => {
    asaas.deletePayment.mockClear();
    const f = fakeMatricula(linha({ status: "pendente" }), true, [{ id: "c1", status: "pendente", due_date: "2999-01-01", description: "Mensalidade", asaas_payment_id: "pay_1", product_id: null }]);
    const r = await aplicarDesconto(f.cliente, asaas, pedido);
    expect(r.cobrancasRecriadas).toBe(0);
    expect(asaas.deletePayment).not.toHaveBeenCalled();
  });
});

describe("lerDescontoDaMatricula", () => {
  it("devolve cheio, desconto e se pode aplicar", async () => {
    const f = fakeMatricula(linha({ monthly_amount: 150, desconto_mensal: 50, desconto_motivo: "bolsa" }));
    expect(await lerDescontoDaMatricula(f.cliente, "M1")).toMatchObject({ disponivel: true, mensal: 150, desconto: 50, cheio: 200, motivo: "bolsa", podeAplicar: true });
  });
  it("sem a migration: indisponível, sem derrubar", async () => {
    const f = fakeSupabase({ enrollments: semColuna() });
    const r = await lerDescontoDaMatricula(f.cliente, "M1");
    expect(r.disponivel).toBe(false);
  });
  it("cortesia (valor zero) não pode receber desconto", async () => {
    expect((await lerDescontoDaMatricula(fakeMatricula(linha({ monthly_amount: 0 })).cliente, "M1")).podeAplicar).toBe(false);
  });
});
