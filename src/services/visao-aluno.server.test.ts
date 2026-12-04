import { describe, expect, it, vi } from "vitest";
import { fakeSupabase } from "@/test/fake-supabase";

vi.mock("@/lib/frequencia/carregar-evolucao", () => ({
  carregarEvolucao: vi.fn(async () => ({ evolucao: { fake: true }, presencasNoAno: 7 })),
}));

import { exigirAdminMaster, visaoDoAluno } from "./visao-aluno.server";

describe("exigirAdminMaster", () => {
  it("sem usuário, recusa", async () => {
    const { cliente } = fakeSupabase({});
    await expect(exigirAdminMaster(cliente, undefined)).rejects.toThrow("Não autenticado");
  });

  it("quem não tem o papel admin_master é recusado (admin comum não entra)", async () => {
    const { cliente, chamadas } = fakeSupabase({ user_roles: { data: null } });
    await expect(exigirAdminMaster(cliente, "u1")).rejects.toThrow("somente o Admin master");
    // A consulta filtra pelo papel certo (não aceita "admin").
    expect(chamadas.filter((c) => c.metodo === "eq").map((c) => c.args)).toContainEqual(["role", "admin_master"]);
  });

  it("Admin master passa e devolve o id", async () => {
    const { cliente } = fakeSupabase({ user_roles: { data: { role: "admin_master" } } });
    await expect(exigirAdminMaster(cliente, "u1")).resolves.toBe("u1");
  });

  it("erro do banco não vira permissão", async () => {
    const { cliente } = fakeSupabase({ user_roles: { error: new Error("falhou") } });
    await expect(exigirAdminMaster(cliente, "u1")).rejects.toThrow("falhou");
  });
});

describe("visaoDoAluno", () => {
  const aluno = {
    id: "a1",
    full_name: "Ana Souza",
    status: "ativo",
    belt: "azul",
    degree: 1,
    is_minor: false,
    photo_url: null,
    created_at: "2026-01-01",
    birth_date: "1990-01-01",
    enrollments: [
      { status: "cancelada", plans: { name: "Antigo" } },
      { status: "ativa", plans: { name: "Mensal" } },
    ],
  };

  it("aluno inexistente dá erro claro", async () => {
    const { cliente } = fakeSupabase({ students: { data: null }, charges: { data: [] } });
    await expect(visaoDoAluno({ supabase: cliente, studentId: "x" })).rejects.toThrow("Aluno não encontrado");
  });

  it("monta o que o aluno vê: matrícula ativa primeiro, cobranças só dele e evolução", async () => {
    const { cliente, chamadas } = fakeSupabase({
      students: { data: aluno },
      charges: { data: [{ id: "c1", student_id: "a1", amount: 100, due_date: "2026-12-10", status: "pendente", description: null }] },
    });
    const v = await visaoDoAluno({ supabase: cliente, studentId: "a1", agora: new Date("2026-12-04T15:00:00Z") });
    expect(v.alunos).toHaveLength(1);
    expect(v.alunos[0]?.enrollments[0]?.plans?.name).toBe("Mensal");
    expect(v.cobrancas).toHaveLength(1);
    expect(v.evolucoes[0]).toMatchObject({ studentId: "a1", nome: "Ana Souza", presencasNoAno: 7 });
    // As cobranças são pedidas SÓ do aluno escolhido.
    const eqCobrancas = chamadas.filter((c) => c.tabela === "charges" && c.metodo === "eq").map((c) => c.args);
    expect(eqCobrancas).toContainEqual(["student_id", "a1"]);
  });
});
