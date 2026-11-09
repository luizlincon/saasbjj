import { describe, expect, it } from "vitest";
import { apenasDigitos, mesmaPessoa, validarIdentidade } from "./identidade-cadastro.server";

const MARIA = { id: "p-maria", full_name: "Maria da Silva", birth_date: "1985-03-10", cpf: "52998224725", user_id: "u-maria" };

/** `people`: a consulta por `cpf` e a consulta por `id` respondem coisas diferentes. */
function admin(pessoas: { porCpf?: Record<string, unknown> | null; porId?: Record<string, unknown> | null }) {
  return {
    from: () => {
      let coluna = "";
      const cadeia: any = {
        select: () => cadeia,
        eq: (c: string) => {
          coluna = c;
          return cadeia;
        },
        maybeSingle: async () => ({ data: (coluna === "cpf" ? pessoas.porCpf : pessoas.porId) ?? null, error: null }),
      };
      return cadeia;
    },
  } as never;
}

describe("mesmaPessoa", () => {
  it("nome igual, com ou sem acento e caixa", () => expect(mesmaPessoa({ full_name: "JOÃO PEDRO" }, { full_name: "joao pedro" })).toBe(true));
  it("primeiro e último nome iguais", () => expect(mesmaPessoa({ full_name: "Maria da Silva" }, { full_name: "Maria Souza da Silva" })).toBe(true));
  it("nomes diferentes", () => expect(mesmaPessoa({ full_name: "Maria da Silva" }, { full_name: "Ana Souza" })).toBe(false));
  it("data de nascimento diferente reprova mesmo com o mesmo nome", () => {
    expect(mesmaPessoa({ full_name: "Maria da Silva", birth_date: "1985-03-10" }, { full_name: "Maria da Silva", birth_date: "2015-03-10" })).toBe(false);
  });
  it("falta de data não reprova; falta de nome reprova", () => {
    expect(mesmaPessoa({ full_name: "Maria da Silva" }, { full_name: "Maria da Silva", birth_date: "1985-03-10" })).toBe(true);
    expect(mesmaPessoa({ full_name: "" }, { full_name: "Maria" })).toBe(false);
  });
  it("só dígitos", () => expect(apenasDigitos("529.982.247-25")).toBe("52998224725"));
});

describe("validarIdentidade: dependente (kids)", () => {
  const filho = { full_name: "Pedro da Silva", birth_date: "2015-06-01" };
  const resp = { full_name: "Maria da Silva", cpf: "529.982.247-25" };

  it("CPF do menor igual ao do responsável é recusado (nunca vira a mesma pessoa)", async () => {
    const r = await validarIdentidade(admin({ porCpf: null }), { tipo: "kids", aluno: { ...filho, cpf: "52998224725" }, responsavel: resp, authUserId: null });
    expect(r).toMatchObject({ ok: false, motivo: "cpf_igual_ao_responsavel" });
    if (!r.ok) expect(r.mensagem).toMatch(/igual ao do responsável/);
  });

  it("mesmo e-mail do responsável no menor NÃO é problema (e-mail não identifica pessoa)", async () => {
    const r = await validarIdentidade(admin({ porCpf: null }), { tipo: "kids", aluno: { ...filho }, responsavel: resp, authUserId: null });
    expect(r).toEqual({ ok: true, existingPersonId: undefined });
  });

  it("menor sem CPF e responsável novo: segue", async () => {
    expect((await validarIdentidade(admin({ porCpf: null }), { tipo: "kids", aluno: filho, responsavel: resp, authUserId: null })).ok).toBe(true);
  });

  it("responsável com CPF já cadastrado e nome combinando: reaproveita (2º filho da mesma família)", async () => {
    expect((await validarIdentidade(admin({ porCpf: MARIA }), { tipo: "kids", aluno: filho, responsavel: resp, authUserId: null })).ok).toBe(true);
  });

  it("CPF do responsável que pertence a OUTRA pessoa: recusado", async () => {
    const r = await validarIdentidade(admin({ porCpf: { ...MARIA, full_name: "Carlos Pereira" } }), { tipo: "kids", aluno: filho, responsavel: resp, authUserId: null });
    expect(r).toMatchObject({ ok: false, motivo: "cpf_de_outra_pessoa" });
  });

  it("CPF próprio do menor que já é de outra pessoa (ex.: do pai): recusado", async () => {
    const r = await validarIdentidade(admin({ porCpf: MARIA }), { tipo: "kids", aluno: { ...filho, cpf: "52998224725" }, responsavel: { ...resp, cpf: "11144477735" }, authUserId: null });
    expect(r).toMatchObject({ ok: false, motivo: "cpf_de_outra_pessoa" });
  });

  it("sem responsável e sem cadastro válido: recusado", async () => {
    expect(await validarIdentidade(admin({ porCpf: null }), { tipo: "kids", aluno: filho, authUserId: null })).toMatchObject({ ok: false, motivo: "responsavel_invalido" });
  });

  it("existingPersonId de outra pessoa (visitante ou outro usuário) é descartado: usa o CPF do responsável", async () => {
    const r = await validarIdentidade(admin({ porId: { id: "p-alheia", user_id: "u-outro", cpf: "11144477735" }, porCpf: null }), {
      tipo: "kids", aluno: filho, responsavel: resp, existingPersonId: "p-alheia", authUserId: "u-eu",
    });
    expect(r).toEqual({ ok: true, existingPersonId: undefined });
    const visitante = await validarIdentidade(admin({ porId: { id: "p-alheia", user_id: "u-outro" } }), { tipo: "kids", aluno: filho, responsavel: resp, existingPersonId: "p-alheia", authUserId: null });
    expect(visitante).toEqual({ ok: true, existingPersonId: undefined });
  });

  it("existingPersonId do próprio usuário logado é mantido; se o CPF do menor for o dele, recusa", async () => {
    const meu = { id: "p-maria", user_id: "u-maria", cpf: "52998224725" };
    expect(await validarIdentidade(admin({ porId: meu, porCpf: null }), { tipo: "kids", aluno: filho, existingPersonId: "p-maria", authUserId: "u-maria" })).toEqual({ ok: true, existingPersonId: "p-maria" });
    expect(await validarIdentidade(admin({ porId: meu }), { tipo: "kids", aluno: { ...filho, cpf: "52998224725" }, responsavel: resp, existingPersonId: "p-maria", authUserId: "u-maria" })).toMatchObject({ ok: false, motivo: "cpf_igual_ao_responsavel" });
  });
});

describe("validarIdentidade: adulto", () => {
  const adulto = { full_name: "Maria da Silva", birth_date: "1985-03-10", cpf: "529.982.247-25" };
  it("CPF novo: segue", async () => expect((await validarIdentidade(admin({ porCpf: null }), { tipo: "adulto", aluno: adulto, authUserId: null })).ok).toBe(true));
  it("mesma pessoa voltando (nome e nascimento combinam): reaproveita o cadastro", async () => {
    expect((await validarIdentidade(admin({ porCpf: MARIA }), { tipo: "adulto", aluno: adulto, authUserId: null })).ok).toBe(true);
  });
  it("CPF de outra pessoa (nome diferente): recusado, não sobrescreve o cadastro dela", async () => {
    expect(await validarIdentidade(admin({ porCpf: MARIA }), { tipo: "adulto", aluno: { ...adulto, full_name: "Fulano de Tal" }, authUserId: null })).toMatchObject({ ok: false, motivo: "cpf_de_outra_pessoa" });
  });
  it("mesmo nome mas nascimento diferente: recusado", async () => {
    expect(await validarIdentidade(admin({ porCpf: MARIA }), { tipo: "adulto", aluno: { ...adulto, birth_date: "1999-01-01" }, authUserId: null })).toMatchObject({ ok: false, motivo: "cpf_de_outra_pessoa" });
  });
});
