import { describe, expect, it, vi } from "vitest";
import { fakeSupabase, gravou } from "@/test/fake-supabase";
import { reativarMatricula } from "./matricula-reativar.server";

const HOJE = "2026-12-09";
const matricula = (sobre: Record<string, unknown> = {}) => ({
  id: "e1",
  student_id: "s1",
  status: "cancelada",
  due_day: 10,
  monthly_amount: 110,
  payment_method: "pix",
  plans: { name: "Mensal" },
  students: { full_name: "Gabriel", cpf: "12345678909", email: null, phone: null },
  guardians: null,
  pix_automatic_authorization_id: "auth1",
  pix_automatic_status: "cancelada",
  cartao_id: null,
  cartoes_salvos: null,
  ...sobre,
});

function rodar(o: { m?: unknown; outras?: unknown[]; existente?: unknown[]; regular?: boolean } = {}) {
  const f = fakeSupabase({
    enrollments: (metodos) => (metodos.includes("neq") ? { data: o.outras ?? [] } : { data: o.m ?? matricula() }),
    charges: (metodos) => (metodos.includes("insert") ? { data: null } : { data: o.existente ?? [] }),
    students: { data: null },
  });
  const asaas = {
    getOrCreateCustomer: vi.fn(async () => ({ id: "cus1" })),
    createPayment: vi.fn(async (_p: Record<string, unknown>) => ({ id: "pay1", invoiceUrl: "https://i/1" })),
    deletePayment: vi.fn(async () => undefined),
  };
  const resultado = reativarMatricula(
    { enrollmentId: "e1", usuarioId: "u1" },
    { supabase: f.cliente, asaas: asaas as never, hoje: HOJE, saude: async () => ({ is_regular: o.regular ?? true }), conferirVaga: async () => undefined },
  );
  return { ...f, asaas, resultado };
}

describe("reativarMatricula", () => {
  it("cancelada_volta_ativa_cria_a_proxima_cobranca_e_reativa_o_aluno", async () => {
    const { chamadas, asaas, resultado } = rodar();
    expect(await resultado).toEqual({ proximoVencimento: "2026-12-10", statusAluno: "ativo" });
    expect(asaas.createPayment).toHaveBeenCalledTimes(1);
    // PIX Automático desligado no cancelamento: a cobrança não leva a autorização.
    expect(asaas.createPayment.mock.calls[0]![0]).not.toHaveProperty("pixAutomaticAuthorizationId");
    expect(gravou(chamadas, "enrollments", "update").map((c) => c.args[0])).toContainEqual({ status: "ativa" });
    expect(gravou(chamadas, "students", "update").map((c) => c.args[0])).toContainEqual({ status: "ativo" });
  });

  it("marca_as_canceladas_para_o_gerador_nao_pular_meses_nem_antecipar_a_renovacao", async () => {
    const { chamadas, resultado } = rodar();
    await resultado;
    const marcas = gravou(chamadas, "charges", "update").map((c) => c.args[0]);
    expect(marcas).toContainEqual({ cancelada_por_trava: true });
  });

  it("falha_do_asaas_ao_criar_a_cobranca_nao_muda_a_matricula", async () => {
    const f = fakeSupabase({
      enrollments: (metodos) => (metodos.includes("neq") ? { data: [] } : { data: matricula() }),
      charges: { data: [] },
      students: { data: null },
    });
    const asaas = {
      getOrCreateCustomer: vi.fn(async () => ({ id: "cus1" })),
      createPayment: vi.fn(async () => Promise.reject(new Error("Asaas API error: 500"))),
      deletePayment: vi.fn(),
    };
    await expect(
      reativarMatricula({ enrollmentId: "e1", usuarioId: "u1" }, { supabase: f.cliente, asaas: asaas as never, hoje: HOJE, saude: async () => ({ is_regular: true }), conferirVaga: async () => undefined }),
    ).rejects.toThrow();
    expect(gravou(f.chamadas, "enrollments", "update")).toHaveLength(0);
    expect(gravou(f.chamadas, "charges", "update")).toHaveLength(0);
  });

  it("gera_as_parcelas_do_ciclo_na_hora_e_falha_da_geracao_nao_desfaz_a_reativacao", async () => {
    const f = fakeSupabase({
      enrollments: (metodos) => (metodos.includes("neq") ? { data: [] } : { data: matricula() }),
      charges: { data: [] },
      students: { data: null },
    });
    const asaas = { getOrCreateCustomer: vi.fn(async () => ({ id: "c" })), createPayment: vi.fn(async () => ({ id: "p", invoiceUrl: "u" })), deletePayment: vi.fn() };
    const gerarParcelas = vi.fn(async () => Promise.reject(new Error("asaas fora")));
    const r = await reativarMatricula(
      { enrollmentId: "e1", usuarioId: "u1" },
      { supabase: f.cliente, asaas: asaas as never, hoje: HOJE, saude: async () => ({ is_regular: true }), gerarParcelas, conferirVaga: async () => undefined },
    );
    expect(gerarParcelas).toHaveBeenCalledWith("e1");
    expect(r.statusAluno).toBe("ativo");
    expect(gravou(f.chamadas, "enrollments", "update").map((c) => c.args[0])).toContainEqual({ status: "ativa" });
  });

  it("aluno_com_divida_volta_inadimplente", async () => {
    expect((await rodar({ regular: false }).resultado).statusAluno).toBe("inadimplente");
  });

  it("matricula_ativa_nao_pode_ser_reativada", async () => {
    await expect(rodar({ m: matricula({ status: "ativa" }) }).resultado).rejects.toThrow(/cancelada/);
  });

  it("outra_matricula_aberta_do_aluno_recusa", async () => {
    await expect(rodar({ outras: [{ id: "e2" }] }).resultado).rejects.toThrow(/outra matrícula/);
  });

  it("cobranca_ja_existente_no_vencimento_nao_duplica", async () => {
    const { asaas, resultado } = rodar({ existente: [{ id: "c1" }] });
    expect((await resultado).proximoVencimento).toBeNull();
    expect(asaas.createPayment).not.toHaveBeenCalled();
  });
});

describe("reativarMatricula: limite de alunos", () => {
  it("sem vaga no plano, recusa antes de criar cobrança", async () => {
    const f = fakeSupabase({
      enrollments: (metodos) => (metodos.includes("neq") ? { data: [] } : { data: matricula() }),
      charges: { data: [] },
      students: { data: null },
    });
    const asaas = { getOrCreateCustomer: vi.fn(), createPayment: vi.fn(), deletePayment: vi.fn() };
    await expect(
      reativarMatricula(
        { enrollmentId: "e1", usuarioId: "u1" },
        { supabase: f.cliente, asaas: asaas as never, hoje: HOJE, saude: async () => ({ is_regular: true }), conferirVaga: async () => { throw new Error("limite do plano"); } },
      ),
    ).rejects.toThrow("limite do plano");
    expect(asaas.createPayment).not.toHaveBeenCalled();
    expect(gravou(f.chamadas, "enrollments", "update")).toHaveLength(0);
  });
});
