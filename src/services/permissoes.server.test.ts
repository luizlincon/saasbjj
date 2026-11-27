import { describe, expect, it } from "vitest";
import { exigirPermissao, exigirPermissaoDoUsuario, temPermissaoDoUsuario } from "./permissoes.server";

const FALTA = { code: "PGRST202", message: "function not found" };

function servico(rpc: { data?: unknown; error?: unknown }, papeis: string[]) {
  return {
    rpc: async () => ({ data: rpc.data ?? null, error: rpc.error ?? null }),
    from: () => ({ select: () => ({ eq: async () => ({ data: papeis.map((role) => ({ role })), error: null }) }) }),
  };
}

describe("permissão do usuário (cliente de serviço)", () => {
  it("com a migration: vale o que o banco responde", async () => {
    expect(await temPermissaoDoUsuario(servico({ data: true }, []) as never, "u1", "terminal")).toBe(true);
    expect(await temPermissaoDoUsuario(servico({ data: false }, ["admin"]) as never, "u1", "terminal")).toBe(false);
  });
  it("sem a migration: cai na regra pelo papel (professor opera o terminal; aluno não)", async () => {
    expect(await temPermissaoDoUsuario(servico({ error: FALTA }, ["teacher"]) as never, "u1", "terminal")).toBe(true);
    expect(await temPermissaoDoUsuario(servico({ error: FALTA }, ["teacher"]) as never, "u1", "cadastro_facial")).toBe(false);
    expect(await temPermissaoDoUsuario(servico({ error: FALTA }, ["student"]) as never, "u1", "terminal")).toBe(false);
    await expect(exigirPermissaoDoUsuario(servico({ error: FALTA }, ["student"]) as never, "u1", "terminal")).rejects.toThrow(/Sem permissão/);
  });
  it("outro erro do banco continua sendo erro (nunca libera por engano)", async () => {
    await expect(temPermissaoDoUsuario(servico({ error: { code: "42501" } }, ["admin"]) as never, "u1", "terminal")).rejects.toBeTruthy();
  });
});

describe("permissão do próprio usuário", () => {
  const cliente = (rpc: { data?: unknown; error?: unknown }, papeis: string[]) => ({
    rpc: async () => ({ data: rpc.data ?? null, error: rpc.error ?? null }),
    from: () => ({ select: async () => ({ data: papeis.map((role) => ({ role })), error: null }) }),
  });
  it("sem a migration, admin e professor operam o terminal; aluno é recusado", async () => {
    await expect(exigirPermissao(cliente({ error: FALTA }, ["admin"]) as never, "terminal")).resolves.toBeUndefined();
    await expect(exigirPermissao(cliente({ error: FALTA }, ["teacher"]) as never, "terminal")).resolves.toBeUndefined();
    await expect(exigirPermissao(cliente({ error: FALTA }, ["student"]) as never, "terminal", "Sem permissão para operar o terminal")).rejects.toThrow("Sem permissão para operar o terminal");
  });
  it("com a migration vale o banco", async () => {
    await expect(exigirPermissao(cliente({ data: true }, []) as never, "terminal")).resolves.toBeUndefined();
    await expect(exigirPermissao(cliente({ data: false }, ["admin"]) as never, "terminal")).rejects.toThrow(/Sem permissão/);
  });
});
