import { describe, expect, it } from "vitest";
import { fakeSupabase } from "@/test/fake-supabase";
import { questDoUsuario } from "./checkmat-quest.server";

const AGORA = new Date("2026-12-04T15:00:00Z"); // sexta, 12:00 em Brasília

const kid = { id: "k1", full_name: "Pedro Souza", belt: "cinza", degree: 2, created_at: "2025-01-01", birth_date: "2016-05-10" };
const adulto = { id: "a1", full_name: "Ana Lima", belt: "azul", degree: 1, created_at: "2024-01-01", birth_date: "1990-03-02" };

describe("questDoUsuario", () => {
  it("responsável só com dependentes: perfil responsável, GÁS = 10 por presença, sem ranking", async () => {
    const sb = fakeSupabase({
      students: (m) => (m.includes("in") ? { data: [kid] } : { data: [] }),
      guardians: { data: [{ id: "g1" }] },
      guardian_students: { data: [{ student_id: "k1" }] },
      user_roles: { data: [{ role: "student" }] },
      attendance: { data: [{ attended_on: "2026-12-02" }, { attended_on: "2026-12-02" }, { attended_on: "2026-11-24" }] },
    });
    const r = await questDoUsuario({ supabase: sb.cliente, userId: "u1", agora: AGORA });
    expect(r.perfil).toBe("responsavel");
    expect(r.alunos).toHaveLength(1);
    expect(r.alunos[0]).toMatchObject({ studentId: "k1", tipo: "kids", gas: 30, presencas: 3, presencasNoMes: 2, sequenciaSemanas: 2, faixa: "cinza", grau: 2, ranking: null });
    expect(r.alunos[0]!.nivel.nivel).toBe(1);
  });

  it("escopo: a busca de presença é feita só pelo aluno do usuário", async () => {
    const sb = fakeSupabase({
      students: { data: [kid] },
      guardians: { data: [] },
      user_roles: { data: [{ role: "student" }] },
      attendance: { data: [] },
    });
    await questDoUsuario({ supabase: sb.cliente, userId: "u1", agora: AGORA });
    // Toda busca de presença (a lista do jogo e a contagem do ciclo de graduação) filtra só pelo aluno do usuário.
    const eqs = sb.chamadas.filter((c) => c.tabela === "attendance" && c.metodo === "eq");
    expect(eqs.length).toBeGreaterThan(0);
    for (const e of eqs) expect(e.args).toEqual(["student_id", "k1"]);
  });

  it("administrador sem cadastro de aluno: perfil da equipe e nenhuma ficha", async () => {
    const sb = fakeSupabase({
      students: { data: [] },
      guardians: { data: [] },
      user_roles: { data: [{ role: "admin" }] },
    });
    const r = await questDoUsuario({ supabase: sb.cliente, userId: "u9", agora: AGORA });
    expect(r).toEqual({ perfil: "administrador", alunos: [], parametros: { gasPorPresenca: 10, mesesPorCiclo: 4, temporadaMeses: 4, rankingTamanho: 10, rankingKidsAtivo: true } });
  });

  it("erro do banco na presença não vira dado falso: propaga", async () => {
    const sb = fakeSupabase({
      students: { data: [adulto] },
      guardians: { data: [] },
      user_roles: { data: [] },
      attendance: { error: new Error("falha") },
    });
    await expect(questDoUsuario({ supabase: sb.cliente, userId: "u1", agora: AGORA })).rejects.toThrow("falha");
  });

  describe("extrato de GÁS", () => {
    const base = {
      students: { data: [kid] },
      guardians: { data: [] },
      user_roles: { data: [{ role: "student" }] },
      attendance: { data: [{ attended_on: "2026-12-02" }, { attended_on: "2026-12-01" }] },
    };

    it("o saldo é o do último lançamento e o extrato traz a aula e o saldo depois de cada um", async () => {
      const sb = fakeSupabase({
        ...base,
        gas_extrato: {
          data: [
            { seq: 12, ocorreu_em: "2026-12-02", origem: "presenca", descricao: "Presença confirmada", quantidade: 10, saldo_apos: 130, class_id: "c1" },
            { seq: 9, ocorreu_em: "2026-12-01", origem: "presenca", descricao: "Presença confirmada", quantidade: 10, saldo_apos: 120, class_id: null },
          ],
        },
        classes: { data: [{ id: "c1", name: "Kids Tarde" }] },
      });
      const r = await questDoUsuario({ supabase: sb.cliente, userId: "u1", agora: AGORA });
      const a = r.alunos[0]!;
      expect(a.gas).toBe(130);
      expect(a.extrato).toEqual([
        { seq: 12, data: "2026-12-02", origem: "presenca", descricao: "Presença confirmada", turma: "Kids Tarde", quantidade: 10, saldoApos: 130 },
        { seq: 9, data: "2026-12-01", origem: "presenca", descricao: "Presença confirmada", turma: null, quantidade: 10, saldoApos: 120 },
      ]);
      expect(sb.chamadas.filter((c) => c.tabela === "gas_extrato" && c.metodo === "eq")).toEqual([expect.objectContaining({ args: ["student_id", "k1"] })]);
    });

    it("migration pendente: extrato nulo e saldo pelas presenças (10 cada), sem erro", async () => {
      const sb = fakeSupabase({ ...base, gas_extrato: { error: { code: "PGRST205", message: "no table" } } });
      const a = (await questDoUsuario({ supabase: sb.cliente, userId: "u1", agora: AGORA })).alunos[0]!;
      expect(a.extrato).toBeNull();
      expect(a.gas).toBe(20);
    });

    it("extrato vazio com presenças: não mostra 0, usa a conta pelas presenças", async () => {
      const sb = fakeSupabase({ ...base, gas_extrato: { data: [] } });
      const a = (await questDoUsuario({ supabase: sb.cliente, userId: "u1", agora: AGORA })).alunos[0]!;
      expect(a.extrato).toEqual([]);
      expect(a.gas).toBe(20);
    });

    it("outro erro do banco não vira saldo falso: propaga", async () => {
      const sb = fakeSupabase({ ...base, gas_extrato: { error: new Error("falha") } });
      await expect(questDoUsuario({ supabase: sb.cliente, userId: "u1", agora: AGORA })).rejects.toThrow("falha");
    });
  });
});
