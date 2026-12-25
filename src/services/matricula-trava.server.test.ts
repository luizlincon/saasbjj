import { describe, expect, it, vi } from "vitest";
import { fakeSupabase, gravou } from "@/test/fake-supabase";
import { destravarMatricula, travarMatricula } from "./matricula-trava.server";

const HOJE = "2026-11-08";

function travar(abertas: unknown[], vencidas: "liquidar" | "manter", insertError?: unknown) {
  const { cliente, chamadas } = fakeSupabase({
    enrollments: { data: { id: "m1", student_id: "s1", status: "ativa" } },
    charges: (metodos) => (metodos.includes("in") ? { data: abertas } : {}),
    matricula_travas: insertError ? { error: insertError } : {},
    students: {},
  });
  const asaas = { deletePayment: vi.fn().mockResolvedValue({}) };
  const r = travarMatricula(
    { enrollmentId: "m1", vencidas, usuarioId: "u1", motivo: "viagem" },
    { supabase: cliente, asaas, hoje: HOJE },
  );
  return { r, chamadas, asaas };
}

const futura = { id: "c1", due_date: "2026-12-05", asaas_payment_id: "pay_f" };
const vencida = { id: "c2", due_date: "2026-10-05", asaas_payment_id: "pay_v" };

describe("travarMatricula", () => {
  it("cancela_so_as_futuras_e_mantem_as_vencidas", async () => {
    const t = travar([futura, vencida], "manter");
    expect(await t.r).toEqual({ canceladas: 1, mantidas: 1 });
    expect(t.asaas.deletePayment).toHaveBeenCalledTimes(1);
    expect(t.asaas.deletePayment).toHaveBeenCalledWith("pay_f");
    expect(gravou(t.chamadas, "enrollments", "update")[0]?.args[0]).toEqual({ status: "suspensa" });
    expect(gravou(t.chamadas, "students", "update")[0]?.args[0]).toEqual({ status: "inativo" });
  });

  it("liquidar_cancela_tambem_as_vencidas", async () => {
    const t = travar([futura, vencida], "liquidar");
    expect(await t.r).toEqual({ canceladas: 2, mantidas: 0 });
    expect(t.asaas.deletePayment).toHaveBeenCalledTimes(2);
  });

  it("grava_a_trava_com_motivo_e_quem_travou", async () => {
    const t = travar([], "manter");
    await t.r;
    expect(gravou(t.chamadas, "matricula_travas", "insert")[0]?.args[0]).toMatchObject({
      enrollment_id: "m1",
      student_id: "s1",
      travada_por: "u1",
      motivo: "viagem",
      vencidas: "manter",
    });
  });

  it("trava_aberta_duplicada_e_recusada", async () => {
    const t = travar([], "manter", { code: "23505" });
    await expect(t.r).rejects.toThrow(/já está travada/);
    expect(gravou(t.chamadas, "enrollments", "update")).toHaveLength(0);
  });

  it("falha_no_asaas_desfaz_a_trava_e_nao_suspende", async () => {
    const t = travar([futura], "manter");
    t.asaas.deletePayment.mockRejectedValue(new Error("fora do ar"));
    await expect(t.r).rejects.toThrow(/cancelar as cobranças/);
    expect(gravou(t.chamadas, "matricula_travas", "delete")).toHaveLength(1);
    expect(gravou(t.chamadas, "enrollments", "update")).toHaveLength(0);
  });
});

describe("destravarMatricula", () => {
  function destravar(trava: unknown, saudavel: boolean) {
    const { cliente, chamadas } = fakeSupabase({
      matricula_travas: { data: trava },
      enrollments: { data: { id: "m1", student_id: "s1", due_day: 15, monthly_amount: 130, cycle: "mensal" } },
      charges: { data: [] },
      students: {},
    });
    const asaas = {
      getOrCreateCustomer: vi.fn(),
      createPayment: vi.fn(),
      deletePayment: vi.fn(),
    };
    const saude = vi.fn().mockResolvedValue({ is_regular: saudavel });
    const r = destravarMatricula(
      { enrollmentId: "m1", usuarioId: "u1" },
      { supabase: cliente, asaas, hoje: HOJE, saude },
    );
    return { r, chamadas };
  }

  it("academia_sem_asaas_destrava_sem_criar_cobranca", async () => {
    const { cliente } = fakeSupabase({
      matricula_travas: { data: { id: "t1" } },
      enrollments: { data: { id: "m1", student_id: "s1", due_day: 15, monthly_amount: 130, cycle: "mensal" } },
      charges: { data: [] },
      students: {},
    });
    const asaas = { getOrCreateCustomer: vi.fn(), createPayment: vi.fn(), deletePayment: vi.fn() };
    const saude = vi.fn().mockResolvedValue({ is_regular: true });
    await expect(
      destravarMatricula({ enrollmentId: "m1", usuarioId: "u1" }, { supabase: cliente, asaas, hoje: HOJE, saude, cobrar: false }),
    ).resolves.toEqual({ proximoVencimento: null, statusAluno: "ativo" });
    expect(asaas.getOrCreateCustomer).not.toHaveBeenCalled();
  });

  it("sem_trava_aberta_recusa", async () => {
    await expect(destravar(null, true).r).rejects.toThrow(/não está travada/);
  });

  it("sem_pagador_com_cpf_nao_reativa_em_silencio", async () => {
    // A matrícula do teste não tem dados do pagador: criar a cobrança falha e o erro sobe.
    await expect(destravar({ id: "t1" }, true).r).rejects.toThrow();
  });
});
