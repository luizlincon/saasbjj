import { describe, expect, it, vi } from "vitest";
import { trocarSenhaComProva, validarNovaSenha } from "./troca-senha.server";

function adminFake(opcoes: { cpf?: string | null; erroAuth?: unknown; erroFlag?: unknown } = {}) {
  const gravacoes: { tabela: string; dados: unknown }[] = [];
  const updateUserById = vi.fn(async (_id: string, _attrs: { password: string }) => ({ error: opcoes.erroAuth ?? null }));
  const from = (tabela: string) => {
    const q: Record<string, unknown> = {};
    for (const m of ["select", "eq"]) q[m] = () => q;
    q["update"] = (dados: unknown) => (gravacoes.push({ tabela, dados }), q);
    q["maybeSingle"] = async () => ({ data: opcoes.cpf ? { cpf: opcoes.cpf } : null, error: null });
    q["then"] = (res: (v: unknown) => unknown) => Promise.resolve({ data: null, error: opcoes.erroFlag ?? null }).then(res);
    return q;
  };
  return { admin: { auth: { admin: { updateUserById } }, from } as never, updateUserById, gravacoes };
}

describe("A3 troca de senha com prova", () => {
  it("troca via auth.admin e só então limpa a flag", async () => {
    const { admin, updateUserById, gravacoes } = adminFake({ cpf: "12345678909" });
    await expect(trocarSenhaComProva(admin, "u1", "NovaSenha9")).resolves.toEqual({ ok: true });
    expect(updateUserById).toHaveBeenCalledWith("u1", { password: "NovaSenha9" });
    expect(gravacoes).toEqual([{ tabela: "profiles", dados: { must_change_password: false } }]);
  });

  it("senha fraca, CPF puro/formatado e só dígitos não trocam nem limpam", async () => {
    for (const senha of ["curta1", "somentesenha", "12345678909", "123.456.789-09"]) {
      const { admin, updateUserById, gravacoes } = adminFake({ cpf: "12345678909" });
      await expect(trocarSenhaComProva(admin, "u1", senha)).rejects.toThrow();
      expect(updateUserById).not.toHaveBeenCalled();
      expect(gravacoes).toHaveLength(0);
    }
    expect(() => validarNovaSenha("NovaSenha9", "12345678909")).not.toThrow();
  });

  it("erro no auth não limpa a flag", async () => {
    const { admin, gravacoes } = adminFake({ erroAuth: new Error("auth caiu") });
    await expect(trocarSenhaComProva(admin, "u1", "NovaSenha9")).rejects.toThrow("auth caiu");
    expect(gravacoes).toHaveLength(0);
  });
});
