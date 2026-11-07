import { beforeEach, describe, expect, it, vi } from "vitest";
import { fakeSupabase } from "@/test/fake-supabase";

const mocks = vi.hoisted(() => ({ checkin: vi.fn(), carregar: vi.fn() }));
vi.mock("./checkin-geo.server", () => ({ registrarCheckinGeo: mocks.checkin }));
vi.mock("@/lib/frequencia/carregar-evolucao", () => ({ carregarEvolucao: mocks.carregar }));

import { alunosDoUsuario, checkinDoUsuario, evolucaoDoUsuario } from "./frequencia.server";

const AGORA = new Date("2026-11-03T22:30:00Z");
const PONTO = { latitude: -23.5, longitude: -46.6, precisaoM: 10 };
const ALUNA = {
  id: "s1",
  full_name: "Ana Souza",
  belt: "azul",
  degree: 1,
  created_at: "2025-01-01T00:00:00Z",
};

beforeEach(() => {
  mocks.checkin.mockReset();
  mocks.carregar.mockReset();
});

describe("alunosDoUsuario", () => {
  it("devolve_o_aluno_do_proprio_usuario_filtrando_por_user_id", async () => {
    const f = fakeSupabase({ students: { data: [ALUNA] }, guardians: { data: [] } });
    const r = await alunosDoUsuario({ supabase: f.cliente, userId: "u1" });
    expect(r.map((a) => a.id)).toEqual(["s1"]);
    expect(f.chamadas).toContainEqual({
      tabela: "students",
      metodo: "eq",
      args: ["user_id", "u1"],
    });
    expect(f.chamadas).toContainEqual({
      tabela: "guardians",
      metodo: "eq",
      args: ["user_id", "u1"],
    });
  });

  it("responsavel_ve_os_filhos_via_guardian_students_sem_duplicar", async () => {
    const f = fakeSupabase({
      students: { data: [ALUNA, { ...ALUNA, id: "s2", full_name: "Bia Souza" }] },
      guardians: { data: [{ id: "g1" }] },
      guardian_students: { data: [{ student_id: "s1" }, { student_id: "s2" }] },
    });
    const r = await alunosDoUsuario({ supabase: f.cliente, userId: "u1" });
    expect(r.map((a) => a.id).sort()).toEqual(["s1", "s2"]);
    expect(f.chamadas).toContainEqual({
      tabela: "guardian_students",
      metodo: "in",
      args: ["guardian_id", ["g1"]],
    });
    expect(f.chamadas).toContainEqual({
      tabela: "students",
      metodo: "in",
      args: ["id", ["s1", "s2"]],
    });
  });

  it("sem_vinculo_nenhum_devolve_vazio_e_nao_consulta_guardian_students", async () => {
    const f = fakeSupabase({
      students: { data: [] },
      guardians: { data: [] },
      guardian_students: { data: [] },
    });
    expect(await alunosDoUsuario({ supabase: f.cliente, userId: "u1" })).toEqual([]);
    expect(f.chamadas.some((c) => c.tabela === "guardian_students")).toBe(false);
  });

  it("erro_de_consulta_propaga", async () => {
    const f = fakeSupabase({ students: { error: { message: "x" } }, guardians: { data: [] } });
    await expect(alunosDoUsuario({ supabase: f.cliente, userId: "u1" })).rejects.toBeTruthy();
  });
});

describe("checkinDoUsuario", () => {
  const entrada = { studentId: "s1", ...PONTO };

  it("aluno_de_outra_pessoa_e_recusado_e_nao_registra_nada", async () => {
    const f = fakeSupabase({ students: { data: [] }, guardians: { data: [] } });
    await expect(
      checkinDoUsuario({ supabase: f.cliente, userId: "u1", entrada, now: AGORA }),
    ).rejects.toThrow(/permiss/i);
    expect(mocks.checkin).not.toHaveBeenCalled();
  });

  it("aluno_do_proprio_usuario_registra_com_o_ponto_e_devolve_o_texto_pronto", async () => {
    const f = fakeSupabase({ students: { data: [ALUNA] }, guardians: { data: [] } });
    mocks.checkin.mockResolvedValue({
      aceito: true,
      status: "PRESENCA_REGISTRADA",
      turma: "Adulto 19h",
    });
    const r = await checkinDoUsuario({ supabase: f.cliente, userId: "u1", entrada, now: AGORA });
    expect(mocks.checkin).toHaveBeenCalledWith({
      supabase: f.cliente,
      studentId: "s1",
      ponto: PONTO,
      now: AGORA,
    });
    expect(r).toEqual({ ok: true, texto: "Presença registrada na turma Adulto 19h. Bom treino!" });
  });

  it("responsavel_pode_fazer_check_in_do_filho", async () => {
    const f = fakeSupabase({
      students: { data: [ALUNA] },
      guardians: { data: [{ id: "g1" }] },
      guardian_students: { data: [{ student_id: "s1" }] },
    });
    mocks.checkin.mockResolvedValue({ aceito: true, status: "ALREADY_PRESENT", turma: null });
    const r = await checkinDoUsuario({ supabase: f.cliente, userId: "u1", entrada, now: AGORA });
    expect(r.ok).toBe(true);
  });

  it("pendencia_financeira_nunca_aparece_no_texto", async () => {
    const f = fakeSupabase({ students: { data: [ALUNA] }, guardians: { data: [] } });
    mocks.checkin.mockResolvedValue({
      aceito: true,
      status: "PRESENCA_COM_PENDENCIA",
      turma: "Adulto 19h",
    });
    const r = await checkinDoUsuario({ supabase: f.cliente, userId: "u1", entrada, now: AGORA });
    expect(r).toEqual({ ok: true, texto: "Presença registrada. Procure a recepção." });
  });

  it("recusa_do_gps_vira_texto_e_nao_ok", async () => {
    const f = fakeSupabase({ students: { data: [ALUNA] }, guardians: { data: [] } });
    mocks.checkin.mockResolvedValue({ aceito: false, motivo: "fora_do_raio" });
    const r = await checkinDoUsuario({ supabase: f.cliente, userId: "u1", entrada, now: AGORA });
    expect(r.ok).toBe(false);
    expect(r.texto).toMatch(/academia/);
  });
});

describe("evolucaoDoUsuario", () => {
  it("calcula_a_evolucao_de_cada_aluno_do_usuario_com_a_data_de_brasilia", async () => {
    const f = fakeSupabase({
      students: { data: [ALUNA, { ...ALUNA, id: "s2", full_name: "Bia Souza" }] },
      guardians: { data: [{ id: "g1" }] },
      guardian_students: { data: [{ student_id: "s1" }, { student_id: "s2" }] },
    });
    mocks.carregar.mockImplementation(async ({ aluno }: { aluno: { id: string } }) => ({
      evolucao: { aulasFeitas: aluno.id === "s1" ? 10 : 20 },
      presencasNoAno: 5,
    }));
    // 2026-11-04T01:00Z ainda é 03/11 em Brasília
    const r = await evolucaoDoUsuario({
      supabase: f.cliente,
      userId: "u1",
      agora: new Date("2026-11-04T01:00:00Z"),
    });
    expect(r).toHaveLength(2);
    expect(r[0]).toMatchObject({
      studentId: "s1",
      nome: "Ana Souza",
      belt: "azul",
      degree: 1,
      presencasNoAno: 5,
    });
    expect(mocks.carregar).toHaveBeenCalledWith(expect.objectContaining({ hojeISO: "2026-11-03" }));
  });

  it("sem_alunos_devolve_lista_vazia", async () => {
    const f = fakeSupabase({ students: { data: [] }, guardians: { data: [] } });
    expect(await evolucaoDoUsuario({ supabase: f.cliente, userId: "u1", agora: AGORA })).toEqual(
      [],
    );
    expect(mocks.carregar).not.toHaveBeenCalled();
  });
});
