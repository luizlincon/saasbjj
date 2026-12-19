import { describe, expect, it } from "vitest";
import { brl, resumirSaas, type LinhaDeAcademia } from "./saas-painel";

const base = { slug: "x", trialAte: null, criadaEm: "2026-12-01", planoCodigo: null, planoNome: null, precoCentavos: null, limiteAlunos: null } as const;
const l = (o: Partial<LinhaDeAcademia>): LinhaDeAcademia => ({ id: "i", nome: "A", status: "ativa", alunos: 0, ...base, ...o });

describe("resumirSaas", () => {
  it("conta por status e soma MRR só de ativa/inadimplente com plano", () => {
    const r = resumirSaas([
      l({ status: "ativa", precoCentavos: 9900, alunos: 10 }),
      l({ status: "inadimplente", precoCentavos: 19900, alunos: 5 }),
      l({ status: "trial", alunos: 3 }),
      l({ status: "suspensa", precoCentavos: 34900 }),
      l({ status: "ativa", precoCentavos: null }), // cortesia (academia nº 1)
    ]);
    expect(r.total).toBe(5);
    expect(r.porStatus).toMatchObject({ ativa: 2, inadimplente: 1, trial: 1, suspensa: 1, cancelada: 0 });
    expect(r.mrrCentavos).toBe(29800);
    expect(r.emRiscoCentavos).toBe(19900);
    expect(r.alunosTotal).toBe(18);
  });
  it("lista vazia", () => expect(resumirSaas([]).mrrCentavos).toBe(0));
  it("formata reais", () => expect(brl(19900).replace(/\s/g, " ")).toBe("R$ 199,00"));
});
