import { describe, expect, it } from "vitest";
import { fakeSupabase } from "@/test/fake-supabase";
import { idsDosMeusAlunos } from "./meus-alunos";

describe("idsDosMeusAlunos", () => {
  it("o próprio aluno e os dependentes, sem repetir", async () => {
    const { cliente, chamadas } = fakeSupabase({
      students: { data: [{ id: "a1" }] },
      guardians: { data: [{ id: "g1" }] },
      guardian_students: { data: [{ student_id: "a1" }, { student_id: "k1" }] },
    });
    expect((await idsDosMeusAlunos(cliente, "u-logado")).sort()).toEqual(["a1", "k1"]);
    expect(chamadas.filter((c) => c.metodo === "eq").map((c) => c.args)).toEqual([["user_id", "u-logado"], ["user_id", "u-logado"]]);
    expect(chamadas.find((c) => c.tabela === "guardian_students" && c.metodo === "in")?.args).toEqual(["guardian_id", ["g1"]]);
  });

  it("administrador sem cadastro de aluno nem de responsável: lista vazia, sem consultar vínculos", async () => {
    const { cliente, chamadas } = fakeSupabase({ students: { data: [] }, guardians: { data: [] } });
    expect(await idsDosMeusAlunos(cliente, "adm")).toEqual([]);
    expect(chamadas.some((c) => c.tabela === "guardian_students")).toBe(false);
  });

  it("erro do banco sobe", async () => {
    const { cliente } = fakeSupabase({ students: { error: new Error("falhou") }, guardians: { data: [] } });
    await expect(idsDosMeusAlunos(cliente, "u1")).rejects.toThrow("falhou");
  });
});
