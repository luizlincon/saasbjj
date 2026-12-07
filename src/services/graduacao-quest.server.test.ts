import { beforeEach, describe, expect, it, vi } from "vitest";
import { fakeSupabase, gravou } from "@/test/fake-supabase";

const enfileirar = vi.fn();
vi.mock("./avisos/enfileirar.server", () => ({
  enfileirarAvisoAoAluno: (...a: unknown[]) => enfileirar(...a),
}));

import {
  confirmarGraduacao,
  graduacaoDoAluno,
  proximoPasso,
  prontosParaAvaliar,
} from "./graduacao-quest.server";

const AGORA = new Date("2026-12-04T15:00:00Z"); // 12:00 em Brasília, 04/12
const HOJE = "2026-12-04";

const aluno = {
  id: "a1",
  belt: "azul" as const,
  degree: 1,
  created_at: "2025-01-01T12:00:00Z",
  birth_date: "1990-03-02",
};

beforeEach(() => enfileirar.mockReset().mockResolvedValue({ criados: 1 }));

describe("graduacaoDoAluno", () => {
  it("o ciclo começa na última graduação e as presenças contadas são só as DEPOIS dela", async () => {
    const sb = fakeSupabase({
      graduations: {
        data: [
          { belt: "azul", degree: 1, graduated_on: "2026-10-04" },
          { belt: "azul", degree: 0, graduated_on: "2026-06-01" },
        ],
      },
      enrollments: { data: { start_date: "2025-02-01" } },
      attendance: { data: null },
    });
    const g = await graduacaoDoAluno({ supabase: sb.cliente, aluno, hoje: HOJE });
    expect(g.origemDoCiclo).toBe("graduacao");
    expect(g.ciclo.inicioISO).toBe("2026-10-04");
    expect(g.ciclo.fimISO).toBe("2027-02-04");
    expect(g.ciclo.diasRestantes).toBe(62);
    expect(g.ciclo.grauAlvo).toBe(2);
    expect(g.historico.map((h) => h.data)).toEqual(["2026-10-04", "2026-06-01"]);
    expect(gravou(sb.chamadas, "attendance", "gt")).toEqual([
      expect.objectContaining({ args: ["attended_on", "2026-10-04"] }),
    ]);
    expect(gravou(sb.chamadas, "attendance", "gte")).toHaveLength(0);
  });

  it("sem graduação registrada, o ciclo começa na matrícula (e o dia da matrícula conta)", async () => {
    const sb = fakeSupabase({
      graduations: { data: [] },
      enrollments: { data: { start_date: "2026-09-10" } },
      attendance: {},
    });
    const g = await graduacaoDoAluno({
      supabase: sb.cliente,
      aluno: { ...aluno, degree: 0 },
      hoje: HOJE,
    });
    expect(g.origemDoCiclo).toBe("matricula");
    expect(g.ciclo.inicioISO).toBe("2026-09-10");
    expect(gravou(sb.chamadas, "attendance", "gte")).toEqual([
      expect.objectContaining({ args: ["attended_on", "2026-09-10"] }),
    ]);
  });

  it("sem graduação nem matrícula, usa o dia do cadastro", async () => {
    const sb = fakeSupabase({
      graduations: { data: [] },
      enrollments: { data: null },
      attendance: {},
    });
    const g = await graduacaoDoAluno({ supabase: sb.cliente, aluno, hoje: HOJE });
    expect(g.origemDoCiclo).toBe("cadastro");
    expect(g.ciclo.inicioISO).toBe("2025-01-01");
  });

  it("toda busca é pelo aluno informado", async () => {
    const sb = fakeSupabase({
      graduations: { data: [] },
      enrollments: { data: null },
      attendance: {},
    });
    await graduacaoDoAluno({ supabase: sb.cliente, aluno, hoje: HOJE });
    const eqs = sb.chamadas.filter((c) => c.metodo === "eq");
    expect(eqs.length).toBe(3);
    for (const e of eqs) expect(e.args).toEqual(["student_id", "a1"]);
  });

  it("erro do banco não vira dado falso: propaga", async () => {
    const sb = fakeSupabase({
      graduations: { error: new Error("falha") },
      enrollments: { data: null },
      attendance: {},
    });
    await expect(graduacaoDoAluno({ supabase: sb.cliente, aluno, hoje: HOJE })).rejects.toThrow(
      "falha",
    );
  });
});

describe("prontosParaAvaliar", () => {
  it("lista só quem fechou o ciclo, do mais atrasado para o menos, sem faixa final", async () => {
    const sb = fakeSupabase({
      students: {
        data: [
          {
            id: "s1",
            full_name: "Beto Alves",
            belt: "azul",
            degree: 1,
            birth_date: "1990-01-01",
            created_at: "2025-01-01T12:00:00Z",
          },
          {
            id: "s2",
            full_name: "Ana Lima",
            belt: "roxa",
            degree: 4,
            birth_date: "1988-01-01",
            created_at: "2025-01-01T12:00:00Z",
          },
          {
            id: "s3",
            full_name: "Caio Reis",
            belt: "azul",
            degree: 2,
            birth_date: "1990-01-01",
            created_at: "2025-01-01T12:00:00Z",
          },
          {
            id: "s4",
            full_name: "Mestre Preta",
            belt: "preta",
            degree: 1,
            birth_date: "1980-01-01",
            created_at: "2015-01-01T12:00:00Z",
          },
        ],
      },
      graduations: {
        data: [
          { student_id: "s1", graduated_on: "2026-06-04" }, // fechou em 04/10: 61 dias
          { student_id: "s1", graduated_on: "2026-01-01" },
          { student_id: "s2", graduated_on: "2026-07-04" }, // fechou em 04/11: 30 dias
          { student_id: "s3", graduated_on: "2026-10-20" }, // em andamento
          { student_id: "s4", graduated_on: "2020-01-01" },
        ],
      },
      enrollments: { data: [] },
    });
    const r = await prontosParaAvaliar({ supabase: sb.cliente, agora: AGORA });
    expect(r.map((p) => p.studentId)).toEqual(["s1", "s2"]);
    expect(r[0]).toMatchObject({
      nome: "Beto Alves",
      marco: "proximo_grau",
      alvo: { faixa: "azul", grau: 2 },
      diasDesdeOFim: 61,
      rotuloAlvo: "Azul · 2º grau",
    });
    expect(r[1]).toMatchObject({
      marco: "avaliacao_faixa",
      alvo: { faixa: "marrom", grau: 0 },
      rotuloAlvo: "Marrom",
    });
  });

  it("sem alunos ativos: lista vazia, sem consultar graduações", async () => {
    const sb = fakeSupabase({ students: { data: [] } });
    expect(await prontosParaAvaliar({ supabase: sb.cliente, agora: AGORA })).toEqual([]);
    expect(sb.chamadas.some((c) => c.tabela === "graduations")).toBe(false);
  });
});

describe("proximoPasso", () => {
  it("grau seguinte dentro da faixa; com 4 graus, a próxima faixa no grau 0", () => {
    expect(proximoPasso("azul", 0, false)).toEqual({ faixa: "azul", grau: 1 });
    expect(proximoPasso("azul", 3, false)).toEqual({ faixa: "azul", grau: 4 });
    expect(proximoPasso("azul", 4, false)).toEqual({ faixa: "roxa", grau: 0 });
    expect(proximoPasso("branca", 4, true)).toEqual({ faixa: "cinza_e_branca", grau: 0 });
    expect(proximoPasso("branca", 4, false)).toEqual({ faixa: "azul", grau: 0 });
    expect(proximoPasso("preta", 2, false)).toBeNull();
  });
});

describe("confirmarGraduacao", () => {
  function montar(estudante: Record<string, unknown> | null) {
    return fakeSupabase({
      students: (m) =>
        m.includes("update")
          ? {}
          : m.includes("maybeSingle")
            ? { data: estudante }
            : { data: estudante ? [estudante] : [] },
      graduations: (m) => (m.includes("insert") ? { data: { id: "g1" } } : {}),
    });
  }
  const confirmar = (
    sb: ReturnType<typeof montar>,
    esperado: { faixa: "azul" | "roxa" | "cinza_e_branca"; grau: number },
  ) =>
    confirmarGraduacao({
      supabase: sb.cliente,
      studentId: "a1",
      esperado,
      userId: "prof-1",
      agora: AGORA,
    });

  it("confirma o próximo grau: grava histórico com quem concedeu, atualiza o aluno e avisa", async () => {
    const sb = montar({
      id: "a1",
      full_name: "Ana Lima",
      belt: "azul",
      degree: 1,
      birth_date: "1990-03-02",
    });
    const r = await confirmar(sb, { faixa: "azul", grau: 2 });
    expect(r).toEqual({ ok: true, de: "Azul · 1º grau", para: "Azul · 2º grau" });
    expect(gravou(sb.chamadas, "graduations", "insert")[0]!.args[0]).toMatchObject({
      student_id: "a1",
      belt: "azul",
      degree: 2,
      graduated_on: HOJE,
      awarded_by: "prof-1",
    });
    expect(gravou(sb.chamadas, "students", "update")[0]!.args[0]).toEqual({
      belt: "azul",
      degree: 2,
    });
    expect(enfileirar).toHaveBeenCalledTimes(1);
  });

  it("com 4 graus, confirma a troca de faixa (grau 0)", async () => {
    const sb = montar({
      id: "a1",
      full_name: "Ana Lima",
      belt: "azul",
      degree: 4,
      birth_date: "1990-03-02",
    });
    const r = await confirmar(sb, { faixa: "roxa", grau: 0 });
    expect(r).toMatchObject({ ok: true, para: "Roxa" });
    expect(gravou(sb.chamadas, "students", "update")[0]!.args[0]).toEqual({
      belt: "roxa",
      degree: 0,
    });
  });

  it("criança na Branca com 4 graus vai para Cinza e Branca", async () => {
    const sb = montar({
      id: "a1",
      full_name: "Pedro",
      belt: "branca",
      degree: 4,
      birth_date: "2016-05-10",
    });
    const r = await confirmar(sb, { faixa: "cinza_e_branca", grau: 0 });
    expect(r).toMatchObject({ ok: true });
  });

  it("ficha mudou (clique repetido ou outro professor): recusa e NÃO grava nada", async () => {
    const sb = montar({
      id: "a1",
      full_name: "Ana Lima",
      belt: "azul",
      degree: 2,
      birth_date: "1990-03-02",
    });
    const r = await confirmar(sb, { faixa: "azul", grau: 2 }); // o aluno já está no 2º grau: o passo seguinte é o 3º
    expect(r).toMatchObject({ ok: false, motivo: "fichaMudou" });
    expect(gravou(sb.chamadas, "graduations", "insert")).toHaveLength(0);
    expect(gravou(sb.chamadas, "students", "update")).toHaveLength(0);
    expect(enfileirar).not.toHaveBeenCalled();
  });

  it("não pula etapa: pedir a faixa seguinte com o aluno no 1º grau é recusado", async () => {
    const sb = montar({
      id: "a1",
      full_name: "Ana Lima",
      belt: "azul",
      degree: 1,
      birth_date: "1990-03-02",
    });
    const r = await confirmar(sb, { faixa: "roxa", grau: 0 });
    expect(r).toMatchObject({ ok: false, motivo: "fichaMudou" });
    expect(gravou(sb.chamadas, "graduations", "insert")).toHaveLength(0);
  });

  it("faixa final e aluno inexistente são recusados", async () => {
    const preta = montar({
      id: "a1",
      full_name: "Mestre",
      belt: "preta",
      degree: 1,
      birth_date: "1980-01-01",
    });
    expect(await confirmar(preta, { faixa: "azul", grau: 0 })).toMatchObject({
      ok: false,
      motivo: "faixaFinal",
    });
    const nada = montar(null);
    expect(await confirmar(nada, { faixa: "azul", grau: 1 })).toMatchObject({
      ok: false,
      motivo: "naoEncontrado",
    });
  });

  it("falha ao gravar o histórico vira erro e não atualiza o aluno", async () => {
    const sb = fakeSupabase({
      students: (m) =>
        m.includes("update")
          ? {}
          : m.includes("maybeSingle")
            ? {
                data: {
                  id: "a1",
                  full_name: "Ana",
                  belt: "azul",
                  degree: 1,
                  birth_date: "1990-03-02",
                },
              }
            : { data: [{ id: "a1", full_name: "Ana", belt: "azul", degree: 1 }] },
      graduations: (m) => (m.includes("insert") ? { error: new Error("falha") } : {}),
    });
    const r = await confirmar(sb as never, { faixa: "azul", grau: 2 });
    expect(r).toMatchObject({ ok: false, motivo: "erro" });
    expect(gravou(sb.chamadas, "students", "update")).toHaveLength(0);
  });
});
