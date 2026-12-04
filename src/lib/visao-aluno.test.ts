import { describe, expect, it } from "vitest";
import {
  CHAVE_SESSAO_ADMIN,
  guardarSessaoDoAdmin,
  lerSessaoDoAdmin,
  limparSessaoDoAdmin,
  podeVerComoAluno,
  sessaoDoAdminValida,
  usuarioDoAluno,
  VALIDADE_SESSAO_ADMIN_MS,
  type SessaoDoAdmin,
} from "./visao-aluno";

const item = (extra: Partial<SessaoDoAdmin> = {}): SessaoDoAdmin => ({ access_token: "a", refresh_token: "r", aluno: "Ana", alvo: "u-aluno", criadoEm: 1_000, ...extra });

function storageFalso() {
  const m = new Map<string, string>();
  return {
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => void m.set(k, v),
    removeItem: (k: string) => void m.delete(k),
  };
}

describe("sessão do admin guardada", () => {
  it("guarda, lê e limpa", () => {
    const s = storageFalso();
    guardarSessaoDoAdmin(item(), s);
    expect(lerSessaoDoAdmin(s)).toEqual(item());
    limparSessaoDoAdmin(s);
    expect(lerSessaoDoAdmin(s)).toBeNull();
    expect(s.getItem(CHAVE_SESSAO_ADMIN)).toBeNull();
  });
  it("lixo ou item incompleto vira null (nunca quebra a tela)", () => {
    const s = storageFalso();
    s.setItem(CHAVE_SESSAO_ADMIN, "{nao json");
    expect(lerSessaoDoAdmin(s)).toBeNull();
    s.setItem(CHAVE_SESSAO_ADMIN, JSON.stringify({ access_token: "a" }));
    expect(lerSessaoDoAdmin(s)).toBeNull();
    s.setItem(CHAVE_SESSAO_ADMIN, JSON.stringify({ access_token: "", refresh_token: "r" }));
    expect(lerSessaoDoAdmin(s)).toBeNull();
  });
  it("item sem o login alvo ou sem a hora (formato antigo) não vale", () => {
    const s = storageFalso();
    s.setItem(CHAVE_SESSAO_ADMIN, JSON.stringify({ access_token: "a", refresh_token: "r", aluno: "Ana" }));
    expect(lerSessaoDoAdmin(s)).toBeNull();
  });
});

describe("sessaoDoAdminValida", () => {
  it("vale só para o login alvo, dentro do prazo", () => {
    expect(sessaoDoAdminValida(item(), "u-aluno", 2_000)).toBe(true);
  });
  it("outro usuário logado (ex.: outro aluno no mesmo navegador) não herda a sessão do admin", () => {
    expect(sessaoDoAdminValida(item(), "u-outro", 2_000)).toBe(false);
  });
  it("sem usuário ou sem item: não vale", () => {
    expect(sessaoDoAdminValida(item(), undefined, 2_000)).toBe(false);
    expect(sessaoDoAdminValida(null, "u-aluno", 2_000)).toBe(false);
  });
  it("vencida, ou com hora no futuro, não vale", () => {
    expect(sessaoDoAdminValida(item(), "u-aluno", 1_000 + VALIDADE_SESSAO_ADMIN_MS)).toBe(true);
    expect(sessaoDoAdminValida(item(), "u-aluno", 1_001 + VALIDADE_SESSAO_ADMIN_MS)).toBe(false);
    expect(sessaoDoAdminValida(item({ criadoEm: 9_999_999 }), "u-aluno", 2_000)).toBe(false);
  });
});

describe("usuarioDoAluno", () => {
  const resp = (user_id: string | null) => ({ guardians: { user_id } });
  it("maior de idade: o próprio login", () => {
    expect(usuarioDoAluno({ user_id: "u1", is_minor: false, guardian_students: [resp("g1")] })).toBe("u1");
  });
  it("maior sem login próprio: cai no titular que paga (cônjuge)", () => {
    expect(usuarioDoAluno({ user_id: null, is_minor: false, guardian_students: [resp("g1")] })).toBe("g1");
  });
  it("menor: o responsável com login", () => {
    expect(usuarioDoAluno({ user_id: "u1", is_minor: true, guardian_students: [{ guardians: null }, resp(null), resp("g2")] })).toBe("g2");
  });
  it("menor sem responsável com login: usa o do aluno, se houver", () => {
    expect(usuarioDoAluno({ user_id: "u1", is_minor: true, guardian_students: [resp(null)] })).toBe("u1");
  });
  it("ninguém com login: null", () => {
    expect(usuarioDoAluno({ user_id: null, is_minor: true, guardian_students: [] })).toBeNull();
    expect(usuarioDoAluno({ user_id: null, is_minor: false })).toBeNull();
  });
});

describe("podeVerComoAluno (rota só do dono)", () => {
  it("aceita só o e-mail do dono, ignorando caixa e espaços", () => {
    expect(podeVerComoAluno("luizlincon93@gmail.com")).toBe(true);
    expect(podeVerComoAluno("  LuizLincon93@Gmail.com ")).toBe(true);
  });
  it("recusa qualquer outro e-mail, vazio ou parecido", () => {
    for (const e of ["outro@valloo.com.br", "luizlincon93@gmail.com.br", "xluizlincon93@gmail.com", "", null, undefined]) {
      expect(podeVerComoAluno(e)).toBe(false);
    }
  });
});