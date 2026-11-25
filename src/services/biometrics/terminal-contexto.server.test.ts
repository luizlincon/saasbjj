import { describe, expect, it } from "vitest";
import { fakeSupabase, gravou } from "@/test/fake-supabase";
import { alunosDaTurmaAgoraInternal } from "./terminal-contexto.server";

// Segunda-feira, 19:45 em Brasília (22:45 UTC)
const SEGUNDA_19H45 = new Date("2026-11-09T22:45:00Z");
const ctx = (papel: unknown) => ({ supabase: fakeSupabase({ "rpc:tem_permissao": { data: !!papel } }).cliente, userId: "u" });

describe("alunosDaTurmaAgoraInternal", () => {
  it("sem_papel_de_recepcao_recusa", async () => {
    const admin = fakeSupabase({});
    await expect(alunosDaTurmaAgoraInternal(ctx(null), admin.cliente, SEGUNDA_19H45)).rejects.toThrow(/permissão/);
  });

  it("turma_na_janela_devolve_os_alunos_sem_repetir", async () => {
    const admin = fakeSupabase({
      classes: { data: [{ id: "c1", start_time: "20:00:00", end_time: "21:00:00" }] }, // 15 min antes: dentro
      class_enrollments: { data: [{ student_id: "a" }, { student_id: "b" }, { student_id: "a" }] },
    });
    const r = await alunosDaTurmaAgoraInternal(ctx({ role: "teacher" }), admin.cliente, SEGUNDA_19H45);
    expect(r).toEqual({ alunos: ["a", "b"], turmas: 1 });
    // usa o dia da semana de Brasília (segunda = 1)
    expect(gravou(admin.chamadas, "classes", "contains")[0]?.args).toEqual(["weekdays", [1]]);
  });

  it("turma_fora_da_janela_nao_entra_e_nem_consulta_matriculas", async () => {
    const admin = fakeSupabase({
      classes: {
        data: [
          { id: "cedo", start_time: "08:00:00", end_time: "09:00:00" },
          { id: "tarde", start_time: "21:00:00", end_time: "22:00:00" }, // comeca daqui a 75 min: ainda fora
        ],
      },
      class_enrollments: { data: [{ student_id: "x" }] },
    });
    const r = await alunosDaTurmaAgoraInternal(ctx({ role: "admin" }), admin.cliente, SEGUNDA_19H45);
    expect(r).toEqual({ alunos: [], turmas: 0 });
    expect(gravou(admin.chamadas, "class_enrollments", "select")).toHaveLength(0);
  });

  it("so_alunos_ativos_ou_inadimplentes_e_matricula_ativa", async () => {
    const admin = fakeSupabase({
      classes: { data: [{ id: "c1", start_time: "19:30:00", end_time: "20:30:00" }] },
      class_enrollments: { data: [{ student_id: "a" }] },
    });
    await alunosDaTurmaAgoraInternal(ctx({ role: "teacher" }), admin.cliente, SEGUNDA_19H45);
    expect(gravou(admin.chamadas, "class_enrollments", "eq")[0]?.args).toEqual(["active", true]);
    expect(gravou(admin.chamadas, "class_enrollments", "in").map((c) => c.args[0])).toContain("students.status");
  });

  it("erro_do_banco_nao_vira_lista_vazia", async () => {
    const admin = fakeSupabase({ classes: { error: new Error("banco fora") } });
    await expect(alunosDaTurmaAgoraInternal(ctx({ role: "teacher" }), admin.cliente, SEGUNDA_19H45)).rejects.toThrow("banco fora");
  });
});
