import { describe, expect, it } from "vitest";
import { agruparPorAluno, tipoDoAluno, type CobrancaComAluno, type RelacaoDependente } from "./cobrancas-por-aluno";

const c = (id: string, aluno: { id: string; nome: string; menor: boolean }, due: string, valor = 130): CobrancaComAluno => ({
  id, amount: valor, due_date: due, status: "pendente", students: { id: aluno.id, full_name: aluno.nome, is_minor: aluno.menor },
});
const LUIZ = { id: "s1", nome: "Luiz Lincon", menor: false };
const PEDRO = { id: "s2", nome: "Pedro Lincon", menor: true };
const ANA = { id: "s3", nome: "Ana Lincon", menor: false };
const AMANDA = { id: "s4", nome: "Amanda Lincon", menor: true };

describe("tipoDoAluno", () => {
  it("menor = Kids; cônjuge pelo vínculo; o resto é o titular", () => {
    expect(tipoDoAluno({ is_minor: true }, "filho(a)")).toBe("kids");
    expect(tipoDoAluno({ is_minor: false }, "conjuge")).toBe("conjuge");
    expect(tipoDoAluno({ is_minor: false }, null)).toBe("titular");
    expect(tipoDoAluno({ is_minor: null }, null)).toBe("titular");
  });
});

describe("agruparPorAluno: PIX do adulto e do kids separados", () => {
  const relacoes = new Map<string, RelacaoDependente>([["s2", "filho(a)"], ["s3", "conjuge"], ["s4", "filho(a)"]]);

  it("um grupo por aluno, com o total de cada um (nunca somados)", () => {
    const g = agruparPorAluno([c("1", PEDRO, "2026-12-10", 150), c("2", LUIZ, "2026-12-10", 130), c("3", PEDRO, "2027-01-10", 150)], relacoes);
    expect(g.map((x) => [x.nome, x.tipo, x.total, x.cobrancas.length])).toEqual([
      ["Luiz Lincon", "titular", 130, 1],
      ["Pedro Lincon", "kids", 300, 2],
    ]);
  });

  it("ordem: titular, cônjuge, filhos por nome; dentro do grupo, por vencimento", () => {
    const g = agruparPorAluno(
      [c("1", AMANDA, "2026-12-10"), c("2", PEDRO, "2026-12-10"), c("3", ANA, "2026-12-10"), c("4", LUIZ, "2027-01-10"), c("5", LUIZ, "2026-12-10")],
      relacoes,
    );
    expect(g.map((x) => x.nome)).toEqual(["Luiz Lincon", "Ana Lincon", "Amanda Lincon", "Pedro Lincon"]);
    expect(g[0]!.cobrancas.map((x) => x.due_date)).toEqual(["2026-12-10", "2027-01-10"]);
  });

  it("soma em centavos exatos", () => {
    const g = agruparPorAluno([c("1", LUIZ, "2026-12-10", 0.1), c("2", LUIZ, "2027-01-10", 0.2)], new Map());
    expect(g[0]!.total).toBe(0.3);
  });

  it("sem cobranças: nenhum grupo", () => expect(agruparPorAluno([], new Map())).toEqual([]));
});
