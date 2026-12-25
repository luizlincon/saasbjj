import { describe, expect, it, vi } from "vitest";
import { fakeSupabase } from "@/test/fake-supabase";

vi.mock("@/integrations/supabase/client.server", () => ({ supabaseAdminBruto: {} }));

import { criarAcademia } from "./academia-cadastro.server";

const entrada = { nomeAcademia: "Gracie Centro", slug: "gracie-centro", nomeDono: "João da Silva", email: "Joao@X.com", senha: "umaSenhaBoa1" };

function montar(opc: { slugExiste?: boolean; rpc?: { data?: unknown; error?: unknown }; createUser?: unknown; papeis?: unknown; apagarFalha?: boolean } = {}) {
  const f = fakeSupabase({
    academias: (metodos: string[]) => (metodos.includes("delete") && opc.apagarFalha ? { error: { message: "auditoria imutável" } } : { data: opc.slugExiste ? { id: "x" } : null }),
    user_roles: { error: opc.papeis ?? null },
    "rpc:saas_criar_academia": opc.rpc ?? { data: "ac-1" },
  });
  const createUser = vi.fn().mockResolvedValue(opc.createUser ?? { data: { user: { id: "u-1" } }, error: null });
  const deleteUser = vi.fn().mockResolvedValue({});
  const cliente = { from: (f.cliente as any).from, rpc: (f.cliente as any).rpc, auth: { admin: { createUser, deleteUser } } } as never;
  return { f, createUser, deleteUser, cliente };
}

describe("criarAcademia", () => {
  it("cria a academia, o dono (com app_metadata) e os papéis de administrador", async () => {
    const m = montar();
    const r = await criarAcademia(entrada, m.cliente);
    expect(r).toEqual({ ok: true, slug: "gracie-centro", academiaId: "ac-1" });
    expect(m.createUser).toHaveBeenCalledWith(expect.objectContaining({ email: "joao@x.com", email_confirm: true, app_metadata: { academia_id: "ac-1" } }));
    const upsert = m.f.chamadas.find((c) => c.tabela === "user_roles" && c.metodo === "upsert");
    expect(upsert?.args[0]).toEqual([{ user_id: "u-1", role: "admin" }, { user_id: "u-1", role: "admin_master" }]);
  });

  it("dados inválidos não tocam o banco", async () => {
    const m = montar();
    const r = await criarAcademia({ ...entrada, senha: "123" }, m.cliente);
    expect(r.ok).toBe(false);
    expect(m.f.chamadas).toEqual([]);
  });

  it("endereço já em uso é recusado antes de criar", async () => {
    const m = montar({ slugExiste: true });
    expect(await criarAcademia(entrada, m.cliente)).toEqual({ ok: false, erros: { slug: expect.stringMatching(/em uso/) } });
    expect(m.createUser).not.toHaveBeenCalled();
  });

  it("e-mail já cadastrado desfaz a academia criada", async () => {
    const m = montar({ createUser: { data: null, error: { message: "User already registered" } } });
    const r = await criarAcademia(entrada, m.cliente);
    expect(r).toEqual({ ok: false, erros: { email: expect.stringMatching(/já tem cadastro/) } });
    expect(m.f.chamadas.some((c) => c.tabela === "academias" && c.metodo === "delete")).toBe(true);
  });

  it("falha nos papéis desfaz academia e usuário", async () => {
    const m = montar({ papeis: { message: "boom" } });
    await expect(criarAcademia(entrada, m.cliente)).rejects.toBeTruthy();
    expect(m.deleteUser).toHaveBeenCalledWith("u-1");
    expect(m.f.chamadas.some((c) => c.tabela === "academias" && c.metodo === "delete")).toBe(true);
  });

  it("se a academia não puder ser apagada (auditoria imutável), marca como cancelada e libera o endereço", async () => {
    const m = montar({ createUser: { data: null, error: { message: "User already registered" } }, apagarFalha: true });
    await criarAcademia(entrada, m.cliente);
    const upd = m.f.chamadas.find((c) => c.tabela === "academias" && c.metodo === "update");
    expect(upd?.args[0]).toEqual({ status: "cancelada", slug: "removida-ac-1" });
  });
});
