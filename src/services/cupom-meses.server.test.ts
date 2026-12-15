import { describe, expect, it, vi } from "vitest";
import { fakeSupabase } from "@/test/fake-supabase";
import { concederMesesPagos, type EntradaMesesPagos } from "./cupom-meses.server";

const ENTRADA: EntradaMesesPagos = {
  cupomId: "c6",
  codigo: "SIXPROGRESSIVE",
  meses: 6,
  cpf: "03215816105",
  enrollmentId: "m1",
  studentId: "s1",
  primeiroVencimento: "2026-12-15",
  diaVencimento: 15,
  formaDePagamento: "pix",
  usuarioId: "u1",
  agora: new Date("2026-12-14T18:00:00Z"),
};

/** Parcelas devolvidas pelo banco falso, na ordem inversa de propósito (a função não pode depender da ordem). */
const PARCELAS = ["2027-05-15", "2027-04-15", "2027-03-15", "2027-02-15", "2027-01-15", "2026-12-15"].map((d, i) => ({ id: `p${6 - i}`, due_date: d }));

function montar(opcoes: { insereErro?: unknown; reservou?: boolean; parcelas?: unknown[] } = {}) {
  const f = fakeSupabase({
    // listagem de usos x insert: o insert devolve o id do uso
    cupom_usos: { data: { id: "uso1" } },
    charges: opcoes.insereErro ? { error: opcoes.insereErro } : { data: opcoes.parcelas ?? PARCELAS },
  });
  const cliente = f.cliente as unknown as { rpc: (n: string, a: unknown) => Promise<unknown> };
  const rpcs: Array<[string, unknown]> = [];
  cliente.rpc = async (nome, args) => (rpcs.push([nome, args]), { data: opcoes.reservou ?? true, error: null });
  return { ...f, rpcs };
}

const linhasInseridas = (chamadas: ReturnType<typeof montar>["chamadas"]) =>
  (chamadas.find((c) => c.tabela === "charges" && c.metodo === "insert")?.args[0] ?? []) as Array<Record<string, unknown>>;

describe("concederMesesPagos", () => {
  it("grava as 6 parcelas de uma vez: a 1ª pendente, as outras já pagas, todas de R$ 0,00 e sem Asaas", async () => {
    const { cliente, chamadas } = montar();
    const ativar = vi.fn(async () => undefined);
    const r = await concederMesesPagos(cliente, ENTRADA, ativar);

    expect(r).toEqual({ ok: true, chargeId: "p1", meses: 6, primeiraCobrancaAsaas: "2027-06-15" });
    const linhas = linhasInseridas(chamadas);
    expect(chamadas.filter((c) => c.tabela === "charges" && c.metodo === "insert")).toHaveLength(1); // um INSERT só
    expect(linhas.map((l) => l["due_date"])).toEqual(["2026-12-15", "2027-01-15", "2027-02-15", "2027-03-15", "2027-04-15", "2027-05-15"]);
    expect(linhas.map((l) => l["status"])).toEqual(["pendente", "pago", "pago", "pago", "pago", "pago"]);
    expect(linhas.every((l) => l["amount"] === 0)).toBe(true);
    expect(linhas.slice(1).every((l) => l["paid_amount"] === 0 && l["paid_at"] === "2026-12-14T18:00:00.000Z")).toBe(true);
    expect(linhas[0]).toMatchObject({ paid_amount: null, paid_at: null });
    // todas as linhas têm as mesmas colunas (exigência do INSERT em lote)
    expect(new Set(linhas.map((l) => Object.keys(l).sort().join(",")))).toHaveProperty("size", 1);
    expect(linhas.every((l) => l["origin"] === "admin" && l["enrollment_id"] === "m1" && l["student_id"] === "s1" && l["payment_method"] === "pix")).toBe(true);
    expect(linhas[0]?.["description"]).toBe("Mensalidade 12/2026 - Promoção SIXPROGRESSIVE (1/6)");
    expect(String(linhas[0]?.["notes"])).toContain("15/06/2027");
    // a ativação paga a 1ª parcela (a mais antiga), mesmo com o banco devolvendo fora de ordem
    expect(ativar).toHaveBeenCalledExactlyOnceWith("p1");
  });

  it("reserva o cupom antes e liga o uso à matrícula", async () => {
    const { cliente, chamadas, rpcs } = montar();
    await concederMesesPagos(cliente, ENTRADA, async () => undefined);
    expect(rpcs).toEqual([["reservar_cupom", { _id: "c6" }]]);
    expect(chamadas.some((c) => c.tabela === "cupom_usos" && c.metodo === "insert")).toBe(true);
    expect(chamadas.some((c) => c.tabela === "cupom_usos" && c.metodo === "update")).toBe(true);
  });

  it("cupom esgotado (reserva falha): erro e NADA gravado em cobranças", async () => {
    const { cliente, chamadas } = montar({ reservou: false });
    await expect(concederMesesPagos(cliente, ENTRADA, async () => undefined)).rejects.toThrow(/não está mais disponível/);
    expect(chamadas.some((c) => c.tabela === "charges")).toBe(false);
  });

  it("INSERT falhou: a vaga do cupom volta e o erro sobe (nenhuma parcela, nenhuma ativação)", async () => {
    const { cliente, rpcs } = montar({ insereErro: { message: "boom" } });
    const ativar = vi.fn(async () => undefined);
    await expect(concederMesesPagos(cliente, ENTRADA, ativar)).rejects.toMatchObject({ message: "boom" });
    expect(rpcs.map((r) => r[0])).toEqual(["reservar_cupom", "devolver_cupom"]);
    expect(ativar).not.toHaveBeenCalled();
  });

  it("ativação falhou DEPOIS das parcelas: não devolve o cupom e avisa para não refazer a matrícula", async () => {
    const { cliente, rpcs } = montar();
    const r = await concederMesesPagos(cliente, ENTRADA, async () => {
      throw new Error("motor fora do ar");
    });
    expect(r).toMatchObject({ ok: false, parcelasCriadas: true });
    expect(rpcs.map((x) => x[0])).toEqual(["reservar_cupom"]); // sem devolver_cupom
  });

  it("dia 31: os vencimentos respeitam o fim de cada mês e o mês 7 volta ao dia 31", async () => {
    const f = montar({ parcelas: [{ id: "a", due_date: "2026-12-31" }, { id: "b", due_date: "2027-01-31" }, { id: "c", due_date: "2027-02-28" }] });
    const r = await concederMesesPagos(f.cliente, { ...ENTRADA, meses: 3, primeiroVencimento: "2026-12-31", diaVencimento: 31 }, async () => undefined);
    expect(linhasInseridas(f.chamadas).map((l) => l["due_date"])).toEqual(["2026-12-31", "2027-01-31", "2027-02-28"]);
    expect(r).toMatchObject({ ok: true, primeiraCobrancaAsaas: "2027-03-31" });
  });

  it("número de meses inválido: recusa antes de tocar no banco", async () => {
    const { cliente, chamadas } = montar();
    await expect(concederMesesPagos(cliente, { ...ENTRADA, meses: 0 }, async () => undefined)).rejects.toThrow(/inválido/);
    expect(chamadas).toHaveLength(0);
  });
});
