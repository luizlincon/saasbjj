import { describe, expect, it, vi } from "vitest";
import { confirmarSaidaDoTerminal, type AuthParaSaida } from "./terminal-saida";

function auth(email: string | null, erro: { message?: string } | null = null): AuthParaSaida {
  return {
    getSession: async () => ({ data: { session: email ? { user: { email } } : null } }),
    signInWithPassword: vi.fn(async () => ({ error: erro })),
  };
}

describe("confirmarSaidaDoTerminal", () => {
  it("senha_correta_da_equipe_libera_a_saida_usando_o_email_da_sessao", async () => {
    const a = auth("prof@academia.com");
    expect(await confirmarSaidaDoTerminal(a, "segredo")).toEqual({ ok: true });
    expect(a.signInWithPassword).toHaveBeenCalledWith({ email: "prof@academia.com", password: "segredo" });
  });

  it("senha_errada_nao_sai", async () => {
    expect(await confirmarSaidaDoTerminal(auth("prof@academia.com", { message: "Invalid login" }), "x")).toEqual({
      ok: false,
      motivo: "senha_incorreta",
    });
  });

  it("senha_vazia_nem_consulta_o_servidor", async () => {
    const a = auth("prof@academia.com");
    expect(await confirmarSaidaDoTerminal(a, "")).toEqual({ ok: false, motivo: "senha_vazia" });
    expect(a.signInWithPassword).not.toHaveBeenCalled();
  });

  it("sem_sessao_nao_sai_por_aqui", async () => {
    expect(await confirmarSaidaDoTerminal(auth(null), "x")).toEqual({ ok: false, motivo: "sem_sessao" });
  });
});
