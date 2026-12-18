import { describe, expect, it, vi } from "vitest";
import { fakeSupabase, gravou } from "@/test/fake-supabase";
import { cadastrarProfessor, gerarSenhaTemporaria } from "./equipe.server";

function clienteComAuth(f: ReturnType<typeof fakeSupabase>, createUser: ReturnType<typeof vi.fn>) {
  return { ...(f.cliente as object), from: (f.cliente as any).from, auth: { admin: { createUser } } } as never;
}

describe("gerarSenhaTemporaria", () => {
  it("tem_12_caracteres_e_nao_se_repete", () => {
    const a = gerarSenhaTemporaria();
    expect(a).toMatch(/^[A-Za-z0-9_-]{12}$/);
    expect(gerarSenhaTemporaria()).not.toBe(a);
  });
});

describe("cadastrarProfessor", () => {
  it("cria_login_marca_troca_de_senha_da_o_papel_e_registra_o_professor", async () => {
    const f = fakeSupabase({
      profiles: (m) => (m.includes("update") ? {} : { data: null }), // busca por e-mail: não existe
      user_roles: {},
      teachers: { data: null }, // ainda não é professor
    });
    const createUser = vi.fn().mockResolvedValue({ data: { user: { id: "u-1" } }, error: null });
    const r = await cadastrarProfessor(
      clienteComAuth(f, createUser),
      { fullName: "  Ana   Souza ", email: " ANA@Exemplo.com ", phone: "(61) 99999-0000", belt: "roxa" },
      () => "SenhaFixa1234",
    );

    expect(r).toEqual({ userId: "u-1", senhaTemporaria: "SenhaFixa1234", jaExistia: false });
    expect(createUser).toHaveBeenCalledWith({
      email: "ana@exemplo.com",
      password: "SenhaFixa1234",
      email_confirm: true,
      app_metadata: { academia_id: undefined }, // sem contexto de academia nesta chamada de teste
      user_metadata: { full_name: "Ana Souza" },
    });
    expect(gravou(f.chamadas, "profiles", "update")[0]?.args[0]).toEqual({
      full_name: "Ana Souza",
      phone: "61999990000",
      must_change_password: true,
    });
    expect(gravou(f.chamadas, "user_roles", "upsert")[0]?.args[0]).toEqual({ user_id: "u-1", role: "teacher" });
    expect(gravou(f.chamadas, "teachers", "insert")[0]?.args[0]).toMatchObject({
      user_id: "u-1",
      full_name: "Ana Souza",
      email: "ana@exemplo.com",
      belt: "roxa",
      active: true,
    });
  });

  it("e_mail_ja_cadastrado_reaproveita_o_login_sem_nova_senha", async () => {
    const f = fakeSupabase({
      profiles: { data: { id: "u-9" } },
      user_roles: {},
      teachers: { data: { id: "t-1" } }, // já é professor: atualiza
    });
    const createUser = vi.fn();
    const r = await cadastrarProfessor(clienteComAuth(f, createUser), { fullName: "Ana Souza", email: "ana@exemplo.com" });

    expect(r).toEqual({ userId: "u-9", senhaTemporaria: null, jaExistia: true });
    expect(createUser).not.toHaveBeenCalled();
    expect(gravou(f.chamadas, "teachers", "insert")).toHaveLength(0);
    expect(gravou(f.chamadas, "teachers", "update")).toHaveLength(1);
  });

  it("erro_do_login_para_tudo_e_nao_grava_professor", async () => {
    const f = fakeSupabase({ profiles: { data: null }, user_roles: {}, teachers: { data: null } });
    const createUser = vi.fn().mockResolvedValue({ data: null, error: new Error("senha fraca") });
    await expect(
      cadastrarProfessor(clienteComAuth(f, createUser), { fullName: "Ana Souza", email: "ana@exemplo.com" }),
    ).rejects.toThrow("senha fraca");
    expect(gravou(f.chamadas, "teachers", "insert")).toHaveLength(0);
    expect(gravou(f.chamadas, "user_roles", "upsert")).toHaveLength(0);
  });
});
