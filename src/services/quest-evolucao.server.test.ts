import { describe, expect, it } from "vitest";
import { fakeSupabase, gravou } from "@/test/fake-supabase";
import { definirMetaDoUsuario, metaDoAluno } from "./quest-evolucao.server";

const meuAluno = {
  id: "a1",
  full_name: "Ana",
  belt: "azul",
  degree: 1,
  created_at: "2025-01-01",
  birth_date: "1990-01-01",
};

describe("metaDoAluno", () => {
  it("devolve a meta escolhida", async () => {
    const sb = fakeSupabase({ quest_metas: { data: { treinos_por_mes: 10 } } });
    expect(await metaDoAluno(sb.cliente, "a1")).toEqual({ meta: 10, disponivel: true });
    expect(sb.chamadas.find((c) => c.metodo === "eq")!.args).toEqual(["student_id", "a1"]);
  });

  it("sem meta escolhida: null; valor inválido guardado vira null", async () => {
    expect(await metaDoAluno(fakeSupabase({ quest_metas: { data: null } }).cliente, "a1")).toEqual({
      meta: null,
      disponivel: true,
    });
    expect(
      await metaDoAluno(
        fakeSupabase({ quest_metas: { data: { treinos_por_mes: 99 } } }).cliente,
        "a1",
      ),
    ).toEqual({ meta: null, disponivel: true });
  });

  it("migration ainda não aplicada: indisponível (o campo some); outro erro propaga", async () => {
    expect(
      await metaDoAluno(
        fakeSupabase({ quest_metas: { error: { code: "PGRST205" } } }).cliente,
        "a1",
      ),
    ).toEqual({ meta: null, disponivel: false });
    await expect(
      metaDoAluno(fakeSupabase({ quest_metas: { error: new Error("falha") } }).cliente, "a1"),
    ).rejects.toThrow("falha");
  });
});

describe("definirMetaDoUsuario", () => {
  const montar = () =>
    fakeSupabase({ students: { data: [meuAluno] }, guardians: { data: [] }, quest_metas: {} });

  it("grava a meta do aluno do usuário e quem escolheu", async () => {
    const sb = montar();
    expect(
      await definirMetaDoUsuario({
        supabase: sb.cliente,
        userId: "u1",
        studentId: "a1",
        treinosPorMes: 12,
      }),
    ).toEqual({ meta: 12 });
    const up = gravou(sb.chamadas, "quest_metas", "upsert");
    expect(up).toHaveLength(1);
    expect(up[0]!.args[0]).toMatchObject({
      student_id: "a1",
      treinos_por_mes: 12,
      atualizado_por: "u1",
    });
    expect(up[0]!.args[1]).toEqual({ onConflict: "student_id" });
  });

  it("meta fora de 1 a 31 ou não inteira é recusada, sem gravar", async () => {
    for (const valor of [0, 32, 7.5, Number.NaN, -3]) {
      const sb = montar();
      await expect(
        definirMetaDoUsuario({
          supabase: sb.cliente,
          userId: "u1",
          studentId: "a1",
          treinosPorMes: valor,
        }),
      ).rejects.toThrow("inteiro de 1 a 31");
      expect(gravou(sb.chamadas, "quest_metas", "upsert")).toHaveLength(0);
    }
  });

  it("aluno que não é do usuário nem dependente: recusado, sem gravar", async () => {
    const sb = montar();
    await expect(
      definirMetaDoUsuario({
        supabase: sb.cliente,
        userId: "u1",
        studentId: "outro",
        treinosPorMes: 12,
      }),
    ).rejects.toThrow("Aluno não encontrado");
    expect(gravou(sb.chamadas, "quest_metas", "upsert")).toHaveLength(0);
  });

  it("erro do banco ao gravar propaga", async () => {
    const sb = fakeSupabase({
      students: { data: [meuAluno] },
      guardians: { data: [] },
      quest_metas: { error: new Error("falha") },
    });
    await expect(
      definirMetaDoUsuario({
        supabase: sb.cliente,
        userId: "u1",
        studentId: "a1",
        treinosPorMes: 12,
      }),
    ).rejects.toThrow("falha");
  });
});
