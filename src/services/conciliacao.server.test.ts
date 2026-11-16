import { describe, expect, it, vi } from "vitest";
import { fakeSupabase } from "@/test/fake-supabase";
import { conciliarCobrancas, ehHoraDeConciliar } from "./conciliacao.server";

const AGORA = new Date("2026-12-10T15:05:00Z"); // 12:05 em Brasília

function montar(status: Record<string, { status?: string; deleted?: boolean } | Error>) {
  const linhas = Object.keys(status).map((id, i) => ({
    id: `c${i}`,
    student_id: `s${i}`,
    status: id === "pay_vencida_local" ? "vencido" : "pendente",
    asaas_payment_id: id,
    due_date: "2026-12-09",
  }));
  const sb = fakeSupabase({ charges: { data: linhas } });
  const ativar = vi.fn(async (_id: string) => {});
  const registrarAtraso = vi.fn(async (_c: { id: string; student_id: string | null }) => {});
  const asaas = {
    buscarPagamento: vi.fn(async (id: string) => {
      const r = status[id]!;
      if (r instanceof Error) throw r;
      return r;
    }),
  };
  return { sb, ativar, registrarAtraso, asaas, linhas };
}

describe("conciliarCobrancas", () => {
  it("paga no Asaas e aberta aqui: dá a baixa; vencida no Asaas e pendente aqui: marca vencida; o resto fica", async () => {
    const m = montar({
      pay_paga: { status: "RECEIVED" },
      pay_cartao: { status: "CONFIRMED" },
      pay_atrasada: { status: "OVERDUE" },
      pay_aberta: { status: "PENDING" },
    });
    const r = await conciliarCobrancas({ supabase: m.sb.cliente as never, asaas: m.asaas, ativar: m.ativar, registrarAtraso: m.registrarAtraso, agora: AGORA });
    expect(r).toEqual({ verificadas: 4, baixadas: 2, vencidas: 1, falhas: [] });
    expect(m.ativar).toHaveBeenCalledWith("c0");
    expect(m.ativar).toHaveBeenCalledWith("c1");
    expect(m.registrarAtraso).toHaveBeenCalledWith({ id: "c2", student_id: "s2" });
    expect(m.ativar).toHaveBeenCalledTimes(2);
  });

  it("só olha cobranças em aberto, com id do Asaas, nos últimos 15 dias até hoje (data de Brasília)", async () => {
    const m = montar({ pay_a: { status: "PENDING" } });
    await conciliarCobrancas({ supabase: m.sb.cliente as never, asaas: m.asaas, ativar: m.ativar, registrarAtraso: m.registrarAtraso, agora: AGORA });
    const args = m.sb.chamadas.filter((c) => c.tabela === "charges");
    expect(args).toContainEqual({ tabela: "charges", metodo: "in", args: ["status", ["pendente", "vencido"]] });
    expect(args).toContainEqual({ tabela: "charges", metodo: "gte", args: ["due_date", "2026-11-25"] });
    expect(args).toContainEqual({ tabela: "charges", metodo: "lte", args: ["due_date", "2026-12-10"] });
  });

  it("já vencida aqui (status vencido) e OVERDUE no Asaas: não repete; apagada no Asaas: nunca mexe", async () => {
    const m = montar({ pay_vencida_local: { status: "OVERDUE" }, pay_apagada: { status: "OVERDUE", deleted: true } });
    const r = await conciliarCobrancas({ supabase: m.sb.cliente as never, asaas: m.asaas, ativar: m.ativar, registrarAtraso: m.registrarAtraso, agora: AGORA });
    expect(r.vencidas).toBe(0);
    expect(m.registrarAtraso).not.toHaveBeenCalled();
    expect(m.ativar).not.toHaveBeenCalled();
  });

  it("falha numa cobrança (Asaas fora do ar) não para as outras", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const m = montar({ pay_x: new Error("Asaas API error: 500"), pay_y: { status: "RECEIVED" } });
    const r = await conciliarCobrancas({ supabase: m.sb.cliente as never, asaas: m.asaas, ativar: m.ativar, registrarAtraso: m.registrarAtraso, agora: AGORA });
    expect(r.falhas).toEqual(["c0"]);
    expect(r.baixadas).toBe(1);
    expect(m.ativar).toHaveBeenCalledWith("c1");
  });
});

describe("ehHoraDeConciliar", () => {
  it("só no primeiro quarto de hora de cada hora (timer de 15 em 15 min => 1 vez por hora)", () => {
    expect(ehHoraDeConciliar(new Date("2026-12-10T15:00:15Z"))).toBe(true);
    expect(ehHoraDeConciliar(new Date("2026-12-10T15:14:59Z"))).toBe(true);
    expect(ehHoraDeConciliar(new Date("2026-12-10T15:15:15Z"))).toBe(false);
    expect(ehHoraDeConciliar(new Date("2026-12-10T15:45:15Z"))).toBe(false);
  });
});
