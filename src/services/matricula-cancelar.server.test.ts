import { describe, expect, it, vi } from "vitest";
import { fakeSupabase, gravou } from "@/test/fake-supabase";
import { cancelarMatricula } from "./matricula-cancelar.server";

const matricula = (extra: Record<string, unknown> = {}) => ({
  id: "m1",
  student_id: "s1",
  status: "ativa",
  pix_automatic_authorization_id: null,
  cartao_id: null,
  ...extra,
});

const cobranca = (id: string, due: string, extra: Record<string, unknown> = {}) => ({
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

/** Tabela de cobranças: leitura inicial (só id e vencimento), leitura de cada uma e atualização. */
const tabelaCharges = (lista: ReturnType<typeof cobranca>[]) => (m: string[]) =>
  m.includes("update") ? {} : m.includes("maybeSingle") ? { data: lista[0] } : { data: lista };

const montar = (opcoes: {
  matricula?: Record<string, unknown>;
  cobrancas?: ReturnType<typeof cobranca>[];
  outras?: unknown[];
  asaas?: Record<string, any>;
}) => {
  const asaas = {
    deletePayment: vi.fn().mockResolvedValue({}),
    cancelPixAutomaticAuthorization: vi.fn().mockResolvedValue({}),
    ...(opcoes.asaas ?? {}),
  };
  const { cliente, chamadas } = fakeSupabase({
    enrollments: (m) => (m.includes("maybeSingle") ? { data: matricula(opcoes.matricula) } : m.includes("update") ? {} : { data: opcoes.outras ?? [] }),
    charges: tabelaCharges(opcoes.cobrancas ?? []),
    pagamentos_agrupados_itens: { data: [] },
    students: { data: { status: "ativo" } },
    cartoes_salvos: {},
    matricula_travas: {},
    matricula_cancelamentos: {},
  });
  return { chamadas, asaas, d: { supabase: cliente, asaas, saude: vi.fn().mockResolvedValue({ is_regular: true }), hoje: "2026-11-14" } };
};

describe("cancelarMatricula", () => {
  it("aluno em dia: cancela as futuras no Asaas, marca a matrícula cancelada e o aluno inativo", async () => {
    const { chamadas, asaas, d } = montar({ cobrancas: [cobranca("c1", "2026-12-10"), cobranca("c2", "2027-01-10")] });
    const r = await cancelarMatricula({ enrollmentId: "m1", vencidas: "manter", motivo: "mudou de cidade", usuarioId: "u1" }, d);
    expect(r.canceladas).toBe(2);
    expect(r.statusAluno).toBe("inativo");
    expect(asaas.deletePayment).toHaveBeenCalledTimes(2);
    expect(gravou(chamadas, "enrollments", "update")[0]!.args[0]).toMatchObject({ status: "cancelada" });
    expect(gravou(chamadas, "students", "update").some((c) => (c.args[0] as { status: string }).status === "inativo")).toBe(true);
    expect(gravou(chamadas, "matricula_cancelamentos", "insert")[0]!.args[0]).toMatchObject({ motivo: "mudou de cidade", cobrancas_canceladas: 2 });
  });

  it("vencidas ficam por padrão (manter): o ponto de partida é a primeira mensalidade A VENCER", async () => {
    const { chamadas, d } = montar({ cobrancas: [cobranca("v1", "2026-11-01", { status: "vencido" }), cobranca("c1", "2026-12-10")] });
    const r = await cancelarMatricula({ enrollmentId: "m1", vencidas: "manter", usuarioId: "u1" }, d);
    expect(r.mantidas).toBe(1);
    // fakeSupabase ignora filtros: o que importa é QUAL cobrança serviu de ponto de partida (a primeira a vencer, nunca a vencida).
    const partida = chamadas.find((c) => c.tabela === "charges" && c.metodo === "eq" && c.args[0] === "id");
    expect(partida!.args[1]).toBe("c1");
  });

  it("perdoar (liquidar): o ponto de partida é a vencida mais antiga", async () => {
    const { chamadas, d } = montar({ cobrancas: [cobranca("v1", "2026-11-01", { status: "vencido" }), cobranca("c1", "2026-12-10")] });
    const r = await cancelarMatricula({ enrollmentId: "m1", vencidas: "liquidar", usuarioId: "u1" }, d);
    expect(r.mantidas).toBe(0);
    const partida = chamadas.find((c) => c.tabela === "charges" && c.metodo === "eq" && c.args[0] === "id");
    expect(partida!.args[1]).toBe("v1");
  });

  it("cancela o PIX Automático no Asaas e limpa a autorização", async () => {
    const { chamadas, asaas, d } = montar({ matricula: { pix_automatic_authorization_id: "aut_1" }, cobrancas: [cobranca("c1", "2026-12-10")] });
    await cancelarMatricula({ enrollmentId: "m1", vencidas: "manter", usuarioId: "u1" }, d);
    expect(asaas.cancelPixAutomaticAuthorization).toHaveBeenCalledWith("aut_1");
    expect(gravou(chamadas, "enrollments", "update")[0]!.args[0]).toMatchObject({ pix_automatic_authorization_id: null, pix_automatic_status: "cancelada" });
  });

  it("se o Asaas recusa cancelar o PIX Automático, NADA é alterado", async () => {
    const { chamadas, asaas, d } = montar({
      matricula: { pix_automatic_authorization_id: "aut_1" },
      cobrancas: [cobranca("c1", "2026-12-10")],
      asaas: { cancelPixAutomaticAuthorization: vi.fn().mockRejectedValue(new Error("Asaas API error: 500")) },
    });
    await expect(cancelarMatricula({ enrollmentId: "m1", vencidas: "manter", usuarioId: "u1" }, d)).rejects.toThrow(/PIX Autom/);
    expect(asaas.deletePayment).not.toHaveBeenCalled();
    expect(gravou(chamadas, "enrollments", "update")).toHaveLength(0);
  });

  it("se o Asaas recusa uma cobrança, a matrícula NÃO é cancelada", async () => {
    const { chamadas, d } = montar({
      cobrancas: [cobranca("c1", "2026-12-10")],
      asaas: { deletePayment: vi.fn().mockRejectedValue(new Error("Asaas API error: 500")) },
    });
    await expect(cancelarMatricula({ enrollmentId: "m1", vencidas: "manter", usuarioId: "u1" }, d)).rejects.toThrow(/continua ativa/);
    expect(gravou(chamadas, "enrollments", "update")).toHaveLength(0);
    expect(gravou(chamadas, "students", "update")).toHaveLength(0);
  });

  it("matrícula já cancelada é recusada", async () => {
    const { asaas, d } = montar({ matricula: { status: "cancelada" } });
    await expect(cancelarMatricula({ enrollmentId: "m1", vencidas: "manter", usuarioId: "u1" }, d)).rejects.toThrow(/já está cancelada/);
    expect(asaas.deletePayment).not.toHaveBeenCalled();
  });

  it("aluno com outra matrícula em andamento continua com o status", async () => {
    const { chamadas, d } = montar({ cobrancas: [cobranca("c1", "2026-12-10")], outras: [{ id: "m2" }] });
    const r = await cancelarMatricula({ enrollmentId: "m1", vencidas: "manter", usuarioId: "u1" }, d);
    expect(r.statusAluno).toBe("mantido");
    expect(gravou(chamadas, "students", "update").some((c) => (c.args[0] as { status: string }).status === "inativo")).toBe(false);
  });

  it("sem nenhuma cobrança em aberto cancela só a matrícula", async () => {
    const { asaas, d } = montar({ cobrancas: [] });
    const r = await cancelarMatricula({ enrollmentId: "m1", vencidas: "manter", usuarioId: "u1" }, d);
    expect(r.canceladas).toBe(0);
    expect(asaas.deletePayment).not.toHaveBeenCalled();
  });
});

describe("resumoParaCancelar", () => {
  const lista = [
    { amount: 110, due_date: "2026-11-01", status: "vencido" },
    { amount: 110, due_date: "2026-12-10", status: "pendente" },
    { amount: 110, due_date: "2027-01-10", status: "pendente" },
  ];

  it("administração recebe quantidades e valores", async () => {
    const { resumoParaCancelar } = await import("./matricula-cancelar.server");
    const { cliente } = fakeSupabase({ charges: { data: lista } });
    const r = await resumoParaCancelar(cliente, { enrollmentId: "m1", hoje: "2026-11-14", mostrarValores: true });
    expect(r).toEqual({ futuras: 2, vencidas: 1, valorFuturas: 220, valorVencidas: 110 });
  });

  it("professor recebe só quantidades: nenhum valor em reais", async () => {
    const { resumoParaCancelar } = await import("./matricula-cancelar.server");
    const { cliente } = fakeSupabase({ charges: { data: lista } });
    const r = await resumoParaCancelar(cliente, { enrollmentId: "m1", hoje: "2026-11-14", mostrarValores: false });
    expect(r).toEqual({ futuras: 2, vencidas: 1, valorFuturas: null, valorVencidas: null });
  });
});
