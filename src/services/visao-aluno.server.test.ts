import { describe, expect, it, vi } from "vitest";
import { fakeSupabase } from "@/test/fake-supabase";

vi.mock("@/lib/frequencia/carregar-evolucao", () => ({
  carregarEvolucao: vi.fn(async () => ({ evolucao: { fake: true }, presencasNoAno: 7 })),
}));

import { entrarComoAluno, exigirAcessoVisaoDoAluno, exigirAdminMaster, visaoDoAluno } from "./visao-aluno.server";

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

describe("entrarComoAluno", () => {
  const montar = (opcoes: { aluno?: unknown; papeis?: unknown; email?: string | null; hash?: string | null; erroLink?: boolean } = {}) => {
    const base = fakeSupabase({
      students: { data: "aluno" in opcoes ? opcoes.aluno : { id: "a1", full_name: "Ana Souza", user_id: "u-aluno", is_minor: false, guardian_students: [] } },
      user_roles: { data: opcoes.papeis ?? [{ role: "student" }] },
    });
    const getUserById = vi.fn(async () => ({ data: { user: { email: "email" in opcoes ? opcoes.email : "ana@exemplo.com" } }, error: null }));
    const generateLink = vi.fn(async () => ({
      data: { properties: { hashed_token: "hash" in opcoes ? opcoes.hash : "tok123" } },
      error: opcoes.erroLink ? { message: "falhou" } : null,
    }));
    const cliente = { from: (base.cliente as any).from, auth: { admin: { getUserById, generateLink } } } as never;
    return { cliente, getUserById, generateLink };
  };

  it("gera o acesso de uso único do login do aluno e devolve o nome", async () => {
    const { cliente, getUserById, generateLink } = montar();
    const r = await entrarComoAluno({ supabase: cliente, adminId: "adm", studentId: "a1" });
    expect(r).toEqual({ tokenHash: "tok123", nome: "Ana Souza", alvo: "u-aluno" });
    expect(getUserById).toHaveBeenCalledWith("u-aluno");
    expect(generateLink).toHaveBeenCalledWith({ type: "magiclink", email: "ana@exemplo.com" });
  });

  it("aluno inexistente ou sem login: erro claro, nada gerado", async () => {
    const a = montar({ aluno: null });
    await expect(entrarComoAluno({ supabase: a.cliente, adminId: "adm", studentId: "x" })).rejects.toThrow("Aluno não encontrado");
    const b = montar({ aluno: { id: "a1", full_name: "Ana", user_id: null, is_minor: false, guardian_students: [] } });
    await expect(entrarComoAluno({ supabase: b.cliente, adminId: "adm", studentId: "a1" })).rejects.toThrow("ainda não tem login");
    expect(b.generateLink).not.toHaveBeenCalled();
  });

  it("menor entra pelo login do responsável", async () => {
    const { cliente, getUserById } = montar({
      aluno: { id: "a1", full_name: "Duda", user_id: null, is_minor: true, guardian_students: [{ guardians: { user_id: "u-resp" } }] },
    });
    await entrarComoAluno({ supabase: cliente, adminId: "adm", studentId: "a1" });
    expect(getUserById).toHaveBeenCalledWith("u-resp");
  });

  it("recusa login da equipe (admin, admin master, professor) e o do próprio admin", async () => {
    for (const role of ["admin", "admin_master", "teacher"]) {
      const m = montar({ papeis: [{ role: "student" }, { role }] });
      await expect(entrarComoAluno({ supabase: m.cliente, adminId: "adm", studentId: "a1" })).rejects.toThrow("da equipe");
      expect(m.generateLink).not.toHaveBeenCalled();
    }
    const eu = montar();
    await expect(entrarComoAluno({ supabase: eu.cliente, adminId: "u-aluno", studentId: "a1" })).rejects.toThrow("seu próprio");
  });

  it("sem e-mail ou sem token: erro, nunca devolve acesso vazio", async () => {
    const a = montar({ email: null });
    await expect(entrarComoAluno({ supabase: a.cliente, adminId: "adm", studentId: "a1" })).rejects.toThrow("e-mail");
    const b = montar({ hash: null });
    await expect(entrarComoAluno({ supabase: b.cliente, adminId: "adm", studentId: "a1" })).rejects.toThrow("gerar o acesso");
    const c = montar({ erroLink: true });
    await expect(entrarComoAluno({ supabase: c.cliente, adminId: "adm", studentId: "a1" })).rejects.toThrow("gerar o acesso");
  });
});
describe("exigirAcessoVisaoDoAluno (só o dono)", () => {
  const montar = (papel: unknown, email: string | null, erro = false) => {
    const base = fakeSupabase({ user_roles: { data: papel } });
    const getUserById = vi.fn(async () => ({ data: { user: { email } }, error: erro ? { message: "x" } : null }));
    return { from: (base.cliente as any).from, auth: { admin: { getUserById } } } as never;
  };

  it("Admin master com o e-mail do dono passa", async () => {
    await expect(exigirAcessoVisaoDoAluno(montar({ role: "admin_master" }, "luizlincon93@gmail.com"), "u1")).resolves.toBe("u1");
  });
  it("outro Admin master (e-mail diferente) é recusado", async () => {
    await expect(exigirAcessoVisaoDoAluno(montar({ role: "admin_master" }, "outro@valloo.com.br"), "u2")).rejects.toThrow("restrita");
  });
  it("e-mail do dono SEM ser Admin master também é recusado", async () => {
    await expect(exigirAcessoVisaoDoAluno(montar(null, "luizlincon93@gmail.com"), "u1")).rejects.toThrow("somente o Admin master");
  });
  it("não conseguir ler o e-mail nega o acesso (nunca falha aberta)", async () => {
    await expect(exigirAcessoVisaoDoAluno(montar({ role: "admin_master" }, null, true), "u1")).rejects.toThrow("restrita");
  });
});