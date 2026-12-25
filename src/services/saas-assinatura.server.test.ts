import { beforeEach, describe, expect, it } from "vitest";
import { academiaEstaSomenteLeitura, conferirVagaDeAluno, estadoDeCobranca, limparCacheDeCobranca } from "./saas-assinatura.server";

const ID = "aaaaaaaa-0000-0000-0000-000000000001";

/** Cliente falso: devolve a linha configurada por tabela; `students` devolve a contagem. */
function cliente(tabelas: Record<string, unknown>, contagem = 0, pendentes = 0) {
  let consulta = 0;
  return {
    from: (t: string) => {
      const q: Record<string, unknown> = {};
      // `students` é consultado duas vezes: ocupam vaga (1ª) e inativos com matrícula pendente (2ª).
      const fim = t === "students" ? { count: 0, error: null } : { data: tabelas[t] ?? null, error: null };
      for (const m of ["select", "eq", "in"]) q[m] = () => q;
      if (t === "students") q["select"] = () => { fim.count = consulta++ === 0 ? contagem : pendentes; return q; };
      q["maybeSingle"] = () => Promise.resolve(fim);
      q["then"] = (res: (v: unknown) => unknown) => Promise.resolve(fim).then(res);
      return q;
    },
  } as never;
}

beforeEach(() => limparCacheDeCobranca());

describe("estadoDeCobranca", () => {
  it("lê status e plano; status desconhecido vira suspensa", async () => {
    const e = await estadoDeCobranca(ID, cliente({ academias: { id: ID, status: "ativa", trial_ate: null }, academia_assinaturas: { plano_codigo: "pro" }, saas_planos: { codigo: "pro", nome: "Pro", preco_centavos: 19900, limite_alunos: 150 } }));
    expect(e?.plano?.limiteAlunos).toBe(150);
    limparCacheDeCobranca();
    const s = await estadoDeCobranca(ID, cliente({ academias: { id: ID, status: "xpto", trial_ate: null } }));
    expect(s?.academia.status).toBe("suspensa");
  });
});

describe("academiaEstaSomenteLeitura", () => {
  it("suspensa = true; ativa = false", async () => {
    expect(await academiaEstaSomenteLeitura(ID, cliente({ academias: { id: ID, status: "suspensa", trial_ate: null } }))).toBe(true);
    limparCacheDeCobranca();
    expect(await academiaEstaSomenteLeitura(ID, cliente({ academias: { id: ID, status: "ativa", trial_ate: null } }))).toBe(false);
  });
});

describe("conferirVagaDeAluno", () => {
  it("quem está pagando a 1ª matrícula também ocupa vaga", async () => {
    const t = { academias: { id: ID, status: "ativa", trial_ate: null }, academia_assinaturas: { plano_codigo: "inicial" }, saas_planos: { codigo: "inicial", nome: "Inicial", preco_centavos: 9900, limite_alunos: 50 } };
    expect(await conferirVagaDeAluno(cliente(t, 45, 5), ID)).toMatchObject({ ok: false, motivo: "limite" });
    limparCacheDeCobranca();
    expect((await conferirVagaDeAluno(cliente(t, 45, 4), ID)).ok).toBe(true);
  });

  it("recusa no limite do plano e libera abaixo", async () => {
    const t = { academias: { id: ID, status: "ativa", trial_ate: null }, academia_assinaturas: { plano_codigo: "inicial" }, saas_planos: { codigo: "inicial", nome: "Inicial", preco_centavos: 9900, limite_alunos: 50 } };
    expect(await conferirVagaDeAluno(cliente(t, 50), ID)).toMatchObject({ ok: false, motivo: "limite" });
    limparCacheDeCobranca();
    expect((await conferirVagaDeAluno(cliente(t, 10), ID)).ok).toBe(true);
  });
});

describe("falhar fechado (P0)", () => {
  it("sem contexto recusa vaga", async () => {
    expect(await conferirVagaDeAluno(cliente({}), null)).toMatchObject({ ok: false, motivo: "sem_contexto" });
  });
  it("academia inexistente recusa vaga e bloqueia escrita", async () => {
    expect((await conferirVagaDeAluno(cliente({ academias: null }), ID)).ok).toBe(false);
    limparCacheDeCobranca();
    expect(await academiaEstaSomenteLeitura(ID, cliente({ academias: null }))).toBe(true);
  });
  it("erro ao ler status bloqueia escrita (não libera)", async () => {
    const quebrado = {
      from: () => {
        const q: Record<string, unknown> = {};
        for (const m of ["select", "eq", "in"]) q[m] = () => q;
        q["maybeSingle"] = () => Promise.resolve({ data: null, error: { message: "db fora" } });
        return q;
      },
    } as never;
    expect(await academiaEstaSomenteLeitura(ID, quebrado)).toBe(true);
    await expect(conferirVagaDeAluno(quebrado, ID)).rejects.toBeTruthy();
  });
  it("assinatura com plano inexistente não vira sem limite", async () => {
    const t = { academias: { id: ID, status: "ativa", trial_ate: null }, academia_assinaturas: { plano_codigo: "sumiu" }, saas_planos: null };
    await expect(conferirVagaDeAluno(cliente(t, 0), ID)).rejects.toThrow(/Plano da assinatura/);
  });
});
