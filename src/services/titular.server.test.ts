import { describe, expect, it } from "vitest";
import { localizarTitular } from "./titular.server";

const LUIZ = { id: "p1", full_name: "Luiz Lincon Santos", cpf: "52998224725", user_id: "u-luiz" };

/** people responde por `cpf` ou por `user_id`; students/guardians respondem o papel da pessoa. */
function admin(o: { porCpf?: any; porUsuario?: any; aluno?: any; responsavel?: any }) {
  return {
    from: (tabela: string) => {
      let col = "";
      const c: any = {
        select: () => c,
        eq: (k: string) => {
          col = k;
          return c;
        },
        limit: () => c,
        maybeSingle: async () => ({
          data:
            tabela === "people" ? (col === "cpf" ? o.porCpf : o.porUsuario) ?? null : tabela === "students" ? o.aluno ?? null : o.responsavel ?? null,
          error: null,
        }),
      };
      return c;
    },
  } as never;
}

describe("localizarTitular", () => {
  it("visitante digita o CPF de um aluno: vê só o nome abreviado, sem contato nem identificador", async () => {
    const r = await localizarTitular({ admin: admin({ porCpf: LUIZ, aluno: { phone: "11999990000", email: "l@x.com" } }), cpf: "529.982.247-25", authUserId: null });
    expect(r).toEqual({ encontrado: true, nomeExibicao: "Luiz S.", ehVoce: false });
    expect(JSON.stringify(r)).not.toContain("11999990000");
    expect(JSON.stringify(r)).not.toContain("p1");
  });

  it("logado como a própria pessoa: vê o nome completo e os dados para preencher", async () => {
    const r = await localizarTitular({ admin: admin({ porCpf: LUIZ, aluno: { phone: "11999990000", email: "l@x.com" } }), cpf: "52998224725", authUserId: "u-luiz" });
    expect(r).toEqual({
      encontrado: true,
      nomeExibicao: "Luiz Lincon Santos",
      ehVoce: true,
      dados: { full_name: "Luiz Lincon Santos", cpf: "52998224725", phone: "11999990000", email: "l@x.com" },
    });
  });

  it("logado, sem digitar CPF: reconhece pela sessão", async () => {
    const r = await localizarTitular({ admin: admin({ porUsuario: LUIZ, responsavel: { phone: "11988880000", email: null } }), authUserId: "u-luiz" });
    expect(r).toMatchObject({ encontrado: true, ehVoce: true, nomeExibicao: "Luiz Lincon Santos" });
  });

  it("logado como OUTRA pessoa digitando o CPF do Luiz: só nome abreviado", async () => {
    const r = await localizarTitular({ admin: admin({ porCpf: LUIZ, aluno: { phone: "1", email: "e" } }), cpf: "52998224725", authUserId: "u-outro" });
    expect(r).toEqual({ encontrado: true, nomeExibicao: "Luiz S.", ehVoce: false });
  });

  it("CPF inválido, inexistente ou de pessoa sem cadastro de aluno/responsável: não encontrado", async () => {
    expect(await localizarTitular({ admin: admin({ porCpf: LUIZ, aluno: { phone: null, email: null } }), cpf: "111.111.111-11", authUserId: null })).toEqual({ encontrado: false });
    expect(await localizarTitular({ admin: admin({ porCpf: null }), cpf: "52998224725", authUserId: null })).toEqual({ encontrado: false });
    expect(await localizarTitular({ admin: admin({ porCpf: LUIZ }), cpf: "52998224725", authUserId: null })).toEqual({ encontrado: false });
  });

  it("sem CPF e sem login: nada", async () => {
    expect(await localizarTitular({ admin: admin({ porCpf: LUIZ }), authUserId: null })).toEqual({ encontrado: false });
  });
});
