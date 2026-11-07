import { describe, expect, it } from "vitest";
import { recadoVigente, recadosParaExibir, type Recado } from "./regras";

const AGORA = new Date("2026-11-10T15:00:00Z");

const recado = (sobre: Partial<Recado> = {}): Recado => ({
  id: "r1",
  titulo: "Aviso",
  mensagem: "Texto",
  escopo: "todos",
  inicio: "2026-11-10T00:00:00Z",
  fim: "2026-11-20T00:00:00Z",
  umaVez: false,
  ativo: true,
  ...sobre,
});

describe("recadoVigente", () => {
  it("vale dentro do período", () => {
    expect(recadoVigente(recado(), AGORA)).toBe(true);
  });
  it("vale exatamente no início (inclusivo)", () => {
    expect(recadoVigente(recado({ inicio: AGORA.toISOString() }), AGORA)).toBe(true);
  });
  it("não vale exatamente no fim (exclusivo)", () => {
    expect(recadoVigente(recado({ fim: AGORA.toISOString() }), AGORA)).toBe(false);
  });
  it("não vale antes do início", () => {
    expect(recadoVigente(recado({ inicio: "2026-11-10T15:00:01Z" }), AGORA)).toBe(false);
  });
  it("não vale depois do fim", () => {
    expect(recadoVigente(recado({ fim: "2026-11-10T14:59:59Z" }), AGORA)).toBe(false);
  });
  it("não vale se desativado", () => {
    expect(recadoVigente(recado({ ativo: false }), AGORA)).toBe(false);
  });
  it("data inválida nunca vale", () => {
    expect(recadoVigente(recado({ fim: "lixo" }), AGORA)).toBe(false);
    expect(recadoVigente(recado({ inicio: "lixo" }), AGORA)).toBe(false);
  });
});

const base = {
  alvosPorRecado: new Map<string, Set<string>>(),
  alunosDoUsuario: new Set<string>(),
  leiturasDoUsuario: new Set<string>(),
  agora: AGORA,
};

describe("recadosParaExibir", () => {
  it("escopo todos aparece para qualquer usuário logado, mesmo sem aluno", () => {
    const r = recadosParaExibir({ ...base, recados: [recado()] });
    expect(r.map((x) => x.id)).toEqual(["r1"]);
  });

  it("escopo alunos aparece para o aluno-alvo", () => {
    const r = recadosParaExibir({
      ...base,
      recados: [recado({ escopo: "alunos" })],
      alvosPorRecado: new Map([["r1", new Set(["s1"])]]),
      alunosDoUsuario: new Set(["s1"]),
    });
    expect(r).toHaveLength(1);
  });

  it("escopo alunos aparece para o responsável de um aluno-alvo (os ids dele incluem o filho)", () => {
    const r = recadosParaExibir({
      ...base,
      recados: [recado({ escopo: "alunos" })],
      alvosPorRecado: new Map([["r1", new Set(["filho"])]]),
      alunosDoUsuario: new Set(["filho", "outroFilho"]),
    });
    expect(r).toHaveLength(1);
  });

  it("alvo errado nunca vê o recado", () => {
    const r = recadosParaExibir({
      ...base,
      recados: [recado({ escopo: "alunos" })],
      alvosPorRecado: new Map([["r1", new Set(["s1"])]]),
      alunosDoUsuario: new Set(["s2"]),
    });
    expect(r).toEqual([]);
  });

  it("usuário sem aluno nunca vê recado de alunos", () => {
    const r = recadosParaExibir({
      ...base,
      recados: [recado({ escopo: "alunos" })],
      alvosPorRecado: new Map([["r1", new Set(["s1"])]]),
    });
    expect(r).toEqual([]);
  });

  it("escopo alunos sem alvos cadastrados não aparece para ninguém", () => {
    const r = recadosParaExibir({
      ...base,
      recados: [recado({ escopo: "alunos" })],
      alunosDoUsuario: new Set(["s1"]),
    });
    expect(r).toEqual([]);
  });

  it("descarta fora de vigência e desativados", () => {
    const r = recadosParaExibir({
      ...base,
      recados: [
        recado({ id: "a", ativo: false }),
        recado({ id: "b", fim: AGORA.toISOString() }),
        recado({ id: "c", inicio: "2026-11-11T00:00:00Z" }),
        recado({ id: "d" }),
      ],
    });
    expect(r.map((x) => x.id)).toEqual(["d"]);
  });

  it("leitura esconde só os de uma única vez", () => {
    const r = recadosParaExibir({
      ...base,
      recados: [recado({ id: "uma", umaVez: true }), recado({ id: "sempre", umaVez: false })],
      leiturasDoUsuario: new Set(["uma", "sempre"]),
    });
    expect(r.map((x) => x.id)).toEqual(["sempre"]);
  });

  it("uma única vez ainda não lido aparece", () => {
    const r = recadosParaExibir({ ...base, recados: [recado({ umaVez: true })] });
    expect(r).toHaveLength(1);
  });

  it("ordena do mais recente (início) para o mais antigo", () => {
    const r = recadosParaExibir({
      ...base,
      recados: [
        recado({ id: "velho", inicio: "2026-11-01T00:00:00Z" }),
        recado({ id: "novo", inicio: "2026-11-09T00:00:00Z" }),
        recado({ id: "meio", inicio: "2026-11-05T00:00:00Z" }),
      ],
    });
    expect(r.map((x) => x.id)).toEqual(["novo", "meio", "velho"]);
  });

  it("não altera a lista recebida", () => {
    const recados = [
      recado({ id: "velho", inicio: "2026-11-01T00:00:00Z" }),
      recado({ id: "novo", inicio: "2026-11-09T00:00:00Z" }),
    ];
    recadosParaExibir({ ...base, recados });
    expect(recados.map((x) => x.id)).toEqual(["velho", "novo"]);
  });
});
