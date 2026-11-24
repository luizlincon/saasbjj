import { describe, expect, it, vi } from "vitest";
import { aplicarAcesso, consultarAcessos } from "./acesso-aluno.server";

type Linha = Record<string, any>;
interface Chamada {
  tabela: string;
  op: "select" | "update";
  payload?: Linha;
  filtros: Array<[string, unknown]>;
}

/** Cliente de serviço de brinquedo: tabelas em memória, filtros `eq`/`is` de verdade e o `auth.admin` do Supabase. */
function montar(tabelas: Record<string, Linha[]>, usuarios: Record<string, { email: string; last_sign_in_at?: string }>, falhas: { createUser?: string; updateUser?: string } = {}) {
  const chamadas: Chamada[] = [];
  const auth = {
    getUserById: vi.fn(async (id: string) => ({ data: { user: usuarios[id] ? { id, ...usuarios[id] } : null }, error: null })),
    updateUserById: vi.fn(async (_id: string, _attrs: Linha) => ({ data: {}, error: falhas.updateUser ? { message: falhas.updateUser } : null })),
    createUser: vi.fn(async (attrs: Linha) => (falhas.createUser ? { data: null, error: { message: falhas.createUser } } : { data: { user: { id: "novo-user", email: attrs["email"] } }, error: null })),
  };
  const admin = {
    auth: { admin: auth },
    from(tabela: string) {
      const c: Chamada = { tabela, op: "select", filtros: [] };
      const casa = (l: Linha) => c.filtros.every(([col, v]) => (v === null ? l[col] == null : l[col] === v));
      const b: any = {
        select: () => b,
        update: (v: Linha) => {
          c.op = "update";
          c.payload = v;
          return b;
        },
        eq: (col: string, v: unknown) => (c.filtros.push([col, v]), b),
        is: (col: string, v: unknown) => (c.filtros.push([col, v]), b),
        maybeSingle: async () => (chamadas.push(c), { data: (tabelas[tabela] ?? []).find(casa) ?? null, error: null }),
        then: (res: (v: unknown) => unknown) => {
          chamadas.push(c);
          return Promise.resolve({ data: c.op === "select" ? (tabelas[tabela] ?? []).filter(casa) : null, error: null }).then(res);
        },
      };
      return b;
    },
  };
  return { admin, auth, chamadas };
}

const SORTEIO = (n: number) => 1 % n;
const aluno = (o: Linha = {}) => ({ id: "s1", full_name: "Apolo", email: null, cpf: null, is_minor: true, user_id: null, ...o });
const mae: Linha = { id: "g1", full_name: "Luisa", email: "luisa@x.com", cpf: "11144477735", user_id: "u-mae", people_id: "p-mae" };

describe("consultarAcessos", () => {
  it("menor: mostra o e-mail do cadastro e o de login do responsável, e avisa quando divergem", async () => {
    const { admin } = montar(
      { students: [aluno()], guardian_students: [{ student_id: "s1", relationship: "mae", is_payer: true, guardians: mae }], profiles: [{ id: "u-mae", must_change_password: true }] },
      { "u-mae": { email: "luisa.antigo@x.com", last_sign_in_at: "2026-11-20T10:00:00Z" } },
    );
    const r = await consultarAcessos(admin, "s1");
    expect(r.aluno).toEqual({ id: "s1", nome: "Apolo", menor: true });
    expect(r.pessoas).toHaveLength(1);
    expect(r.pessoas[0]).toMatchObject({ tipo: "responsavel", nome: "Luisa", pagador: true, emailCadastro: "luisa@x.com", emailLogin: "luisa.antigo@x.com", divergente: true, temConta: true, trocarSenha: true, temCpf: true, ultimoAcesso: "2026-11-20T10:00:00Z" });
  });

  it("adulto sem conta ainda: só o e-mail do cadastro", async () => {
    const { admin } = montar({ students: [aluno({ is_minor: false, email: "ana@x.com" })], guardian_students: [] }, {});
    const r = await consultarAcessos(admin, "s1");
    expect(r.pessoas[0]).toMatchObject({ tipo: "aluno", emailCadastro: "ana@x.com", temConta: false, emailLogin: null, divergente: false });
  });

  it("aluno inexistente dá erro claro", async () => {
    const { admin } = montar({ students: [], guardian_students: [] }, {});
    await expect(consultarAcessos(admin, "nada")).rejects.toThrow("Aluno não encontrado");
  });
});

describe("aplicarAcesso", () => {
  const base = (): Record<string, Linha[]> => ({ students: [aluno()], guardian_students: [{ student_id: "s1", relationship: "mae", is_payer: true, guardians: mae }], guardians: [mae], people: [{ id: "p-mae", email: "luisa@x.com", user_id: "u-mae" }], profiles: [{ id: "u-mae", must_change_password: false }] });
  const alvo = { tipo: "responsavel", id: "g1" } as const;

  it("gerar: troca a senha da conta existente, devolve a senha uma vez e exige troca no primeiro acesso", async () => {
    const { admin, auth, chamadas } = montar(base(), { "u-mae": { email: "luisa@x.com" } });
    const r = await aplicarAcesso({ studentId: "s1", alvo, modo: "gerar" }, { admin, sortear: SORTEIO });
    expect(r.criada).toBe(false);
    expect(r.emailLogin).toBe("luisa@x.com");
    expect(r.senhaGerada).toHaveLength(10);
    expect(auth.updateUserById).toHaveBeenCalledWith("u-mae", { password: r.senhaGerada });
    expect(auth.createUser).not.toHaveBeenCalled();
    expect(chamadas.some((c) => c.tabela === "profiles" && c.op === "update" && c.payload?.["must_change_password"] === true)).toBe(true);
  });

  it("cpf: a senha é o CPF só com números e não é devolvida", async () => {
    const { admin, auth } = montar(base(), { "u-mae": { email: "luisa@x.com" } });
    const r = await aplicarAcesso({ studentId: "s1", alvo, modo: "cpf" }, { admin, sortear: SORTEIO });
    expect(auth.updateUserById).toHaveBeenCalledWith("u-mae", { password: "11144477735" });
    expect(r.senhaGerada).toBeUndefined();
  });

  it("cpf sem CPF cadastrado recusa em vez de criar senha fraca", async () => {
    const t = base();
    t["guardians"] = [{ ...mae, cpf: null }];
    t["guardian_students"] = [{ student_id: "s1", relationship: "mae", is_payer: true, guardians: { ...mae, cpf: null } }];
    const { admin, auth } = montar(t, { "u-mae": { email: "luisa@x.com" } });
    await expect(aplicarAcesso({ studentId: "s1", alvo, modo: "cpf" }, { admin, sortear: SORTEIO })).rejects.toThrow(/CPF válido/);
    expect(auth.updateUserById).not.toHaveBeenCalled();
  });

  it("definir: valida a senha digitada", async () => {
    const { admin, auth } = montar(base(), { "u-mae": { email: "luisa@x.com" } });
    await expect(aplicarAcesso({ studentId: "s1", alvo, modo: "definir", senha: "curta" }, { admin, sortear: SORTEIO })).rejects.toThrow(/pelo menos 8/);
    await aplicarAcesso({ studentId: "s1", alvo, modo: "definir", senha: "MinhaSenha9" }, { admin, sortear: SORTEIO });
    expect(auth.updateUserById).toHaveBeenCalledWith("u-mae", { password: "MinhaSenha9" });
  });

  it("recusa alvo que não pertence ao aluno", async () => {
    const { admin, auth } = montar(base(), {});
    await expect(aplicarAcesso({ studentId: "s1", alvo: { tipo: "responsavel", id: "g-de-outro" }, modo: "gerar" }, { admin, sortear: SORTEIO })).rejects.toThrow("ligação");
    expect(auth.updateUserById).not.toHaveBeenCalled();
  });

  it("sem conta: cria o acesso com o e-mail do cadastro e liga ao responsável e à pessoa", async () => {
    const t = base();
    t["guardians"] = [{ ...mae, user_id: null }];
    t["guardian_students"] = [{ student_id: "s1", relationship: "mae", is_payer: true, guardians: { ...mae, user_id: null } }];
    t["people"] = [{ id: "p-mae", email: "luisa@x.com", user_id: null }];
    const { admin, auth, chamadas } = montar(t, {});
    const r = await aplicarAcesso({ studentId: "s1", alvo, modo: "cpf" }, { admin, sortear: SORTEIO });
    expect(r).toMatchObject({ criada: true, emailLogin: "luisa@x.com" });
    expect(auth.createUser).toHaveBeenCalledWith(expect.objectContaining({ email: "luisa@x.com", password: "11144477735", email_confirm: true }));
    expect(chamadas.find((c) => c.tabela === "guardians" && c.op === "update")?.payload).toEqual({ user_id: "novo-user" });
    expect(chamadas.find((c) => c.tabela === "people" && c.op === "update")?.payload).toEqual({ user_id: "novo-user" });
  });

  it("sem conta e sem e-mail válido: pede o e-mail", async () => {
    const t = base();
    t["guardians"] = [{ ...mae, user_id: null, email: "sem-arroba" }];
    t["guardian_students"] = [{ student_id: "s1", relationship: "mae", is_payer: true, guardians: { ...mae, user_id: null, email: "sem-arroba" } }];
    const { admin, auth } = montar(t, {});
    await expect(aplicarAcesso({ studentId: "s1", alvo, modo: "gerar" }, { admin, sortear: SORTEIO })).rejects.toThrow(/e-mail válido/);
    expect(auth.createUser).not.toHaveBeenCalled();
  });

  it("corrigir o e-mail muda o login e o cadastro juntos", async () => {
    const { admin, auth, chamadas } = montar(base(), { "u-mae": { email: "luisa.errado@x.com" } });
    const r = await aplicarAcesso({ studentId: "s1", alvo, modo: "gerar", novoEmail: "  Luisa.Certa@X.com " }, { admin, sortear: SORTEIO });
    expect(r.emailLogin).toBe("luisa.certa@x.com");
    expect(auth.updateUserById).toHaveBeenCalledWith("u-mae", { password: r.senhaGerada, email: "luisa.certa@x.com", email_confirm: true });
    expect(chamadas.find((c) => c.tabela === "guardians" && c.op === "update")?.payload).toEqual({ email: "luisa.certa@x.com" });
    expect(chamadas.find((c) => c.tabela === "people" && c.op === "update")?.payload).toEqual({ email: "luisa.certa@x.com" });
  });

  it("e-mail novo inválido não toca em nada", async () => {
    const { admin, auth } = montar(base(), { "u-mae": { email: "luisa@x.com" } });
    await expect(aplicarAcesso({ studentId: "s1", alvo, modo: "gerar", novoEmail: "abc" }, { admin, sortear: SORTEIO })).rejects.toThrow("E-mail inválido");
    expect(auth.updateUserById).not.toHaveBeenCalled();
  });

  it("e-mail que já é de outra conta vira mensagem em português", async () => {
    const { admin } = montar(base(), { "u-mae": { email: "luisa@x.com" } }, { updateUser: "A user with this email address has already been registered" });
    await expect(aplicarAcesso({ studentId: "s1", alvo, modo: "gerar", novoEmail: "outro@x.com" }, { admin, sortear: SORTEIO })).rejects.toThrow(/já pertence a outra conta/);
  });
});
