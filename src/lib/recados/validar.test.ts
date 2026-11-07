import { describe, expect, it } from "vitest";
import { LIMITES, validarNovoRecado } from "./validar";

const ID1 = "11111111-1111-4111-8111-111111111111";
const ID2 = "22222222-2222-4222-8222-222222222222";

const entrada = (sobre: Record<string, unknown> = {}) => ({
  titulo: "Reunião de pais",
  mensagem: "Sábado às 10h.",
  inicio: "2026-11-10T10:00:00.000Z",
  fim: "2026-11-17T10:00:00.000Z",
  escopo: "todos",
  umaVez: true,
  studentIds: [],
  ...sobre,
});

describe("validarNovoRecado", () => {
  it("aceita um recado para todos e limpa os alvos", () => {
    const r = validarNovoRecado(entrada({ studentIds: [ID1] }));
    expect(r.escopo).toBe("todos");
    expect(r.studentIds).toEqual([]);
  });

  it("apara espaços de título e mensagem, mas preserva quebras de linha internas", () => {
    const r = validarNovoRecado(entrada({ titulo: "  Oi  ", mensagem: "  a\nb  " }));
    expect(r.titulo).toBe("Oi");
    expect(r.mensagem).toBe("a\nb");
  });

  it("recusa título vazio ou só espaços", () => {
    expect(() => validarNovoRecado(entrada({ titulo: "   " }))).toThrow(/título/i);
  });

  it("recusa mensagem vazia", () => {
    expect(() => validarNovoRecado(entrada({ mensagem: "" }))).toThrow(/mensagem/i);
  });

  it("recusa título e mensagem acima do limite", () => {
    expect(() => validarNovoRecado(entrada({ titulo: "a".repeat(LIMITES.titulo + 1) }))).toThrow(
      /título/i,
    );
    expect(() =>
      validarNovoRecado(entrada({ mensagem: "a".repeat(LIMITES.mensagem + 1) })),
    ).toThrow(/mensagem/i);
  });

  it("aceita exatamente o limite", () => {
    expect(() =>
      validarNovoRecado(
        entrada({ titulo: "a".repeat(LIMITES.titulo), mensagem: "a".repeat(LIMITES.mensagem) }),
      ),
    ).not.toThrow();
  });

  it("recusa fim igual ou anterior ao início", () => {
    expect(() => validarNovoRecado(entrada({ fim: "2026-11-10T10:00:00.000Z" }))).toThrow(/fim/i);
    expect(() => validarNovoRecado(entrada({ fim: "2026-11-09T10:00:00.000Z" }))).toThrow(/fim/i);
  });

  it("recusa data inválida", () => {
    expect(() => validarNovoRecado(entrada({ inicio: "ontem" }))).toThrow();
    expect(() => validarNovoRecado(entrada({ fim: "" }))).toThrow();
  });

  it("recusa escopo desconhecido", () => {
    expect(() => validarNovoRecado(entrada({ escopo: "professores" }))).toThrow();
  });

  it("escopo alunos exige ao menos um aluno", () => {
    expect(() => validarNovoRecado(entrada({ escopo: "alunos", studentIds: [] }))).toThrow(
      /aluno/i,
    );
  });

  it("escopo alunos aceita ids e remove duplicados", () => {
    const r = validarNovoRecado(entrada({ escopo: "alunos", studentIds: [ID1, ID2, ID1] }));
    expect(r.studentIds).toEqual([ID1, ID2]);
  });

  it("escopo alunos recusa mais de 500 alunos", () => {
    const ids = Array.from(
      { length: LIMITES.alunos + 1 },
      (_, i) => `00000000-0000-4000-8000-${String(i).padStart(12, "0")}`,
    );
    expect(() => validarNovoRecado(entrada({ escopo: "alunos", studentIds: ids }))).toThrow(/500/);
  });

  it("escopo alunos aceita exatamente 500", () => {
    const ids = Array.from(
      { length: LIMITES.alunos },
      (_, i) => `00000000-0000-4000-8000-${String(i).padStart(12, "0")}`,
    );
    expect(
      validarNovoRecado(entrada({ escopo: "alunos", studentIds: ids })).studentIds,
    ).toHaveLength(500);
  });

  it("recusa id de aluno que não é uuid", () => {
    expect(() => validarNovoRecado(entrada({ escopo: "alunos", studentIds: ["abc"] }))).toThrow();
  });

  it("normaliza as datas para ISO", () => {
    const r = validarNovoRecado(entrada({ inicio: "2026-11-10T07:00:00-03:00" }));
    expect(r.inicio).toBe("2026-11-10T10:00:00.000Z");
  });
});
