import { describe, expect, it } from "vitest";
import {
  desafioAberto,
  diaDaSemana,
  ehDiaDeDesafio,
  escolherTarefa,
  estadoDeTentativas,
  haTokenPossivel,
  normalizarToken,
  tokenConfere,
  tokenDoTelefone,
  type TarefaDoCatalogo,
} from "./quest-desafios";

describe("TOKEN = 4 últimos dígitos do telefone do responsável", () => {
  it("extrai dos dígitos, com ou sem máscara e código do país", () => {
    expect(tokenDoTelefone("(61) 99876-5432")).toBe("5432");
    expect(tokenDoTelefone("+55 61 998765432")).toBe("5432");
    expect(tokenDoTelefone("5432")).toBeNull();
    expect(tokenDoTelefone(null)).toBeNull();
    expect(tokenDoTelefone("abc")).toBeNull();
  });
  it("normalizarToken aceita só 4 dígitos", () => {
    expect(normalizarToken(" 5432 ")).toBe("5432");
    expect(normalizarToken("54-32")).toBe("5432");
    expect(normalizarToken("543")).toBeNull();
    expect(normalizarToken("54321")).toBeNull();
    expect(normalizarToken("")).toBeNull();
  });
  it("confere com qualquer responsável com telefone; ignora quem não tem", () => {
    const telefones = ["(61) 98888-1111", null, "61 97777-2222"];
    expect(tokenConfere("1111", telefones)).toBe(true);
    expect(tokenConfere("2222", telefones)).toBe(true);
    expect(tokenConfere("3333", telefones)).toBe(false);
    expect(tokenConfere("111", telefones)).toBe(false);
    expect(tokenConfere("1111", [null, ""])).toBe(false);
    expect(tokenConfere("1111", [])).toBe(false);
  });
  it("haTokenPossivel", () => {
    expect(haTokenPossivel(["12", null])).toBe(false);
    expect(haTokenPossivel(["61988881111"])).toBe(true);
  });
});

describe("tentativas", () => {
  it("bloqueia ao atingir o limite", () => {
    expect(estadoDeTentativas(0, 5)).toEqual({ bloqueado: false, restantes: 5 });
    expect(estadoDeTentativas(4, 5)).toEqual({ bloqueado: false, restantes: 1 });
    expect(estadoDeTentativas(5, 5)).toEqual({ bloqueado: true, restantes: 0 });
    expect(estadoDeTentativas(9, 5).bloqueado).toBe(true);
  });
});

const t = (id: string, idade_min: number, idade_max: number, ativa = true): TarefaDoCatalogo => ({ id, titulo: id, orientacao: "x", idade_min, idade_max, gas: null, ativa });

describe("escolherTarefa", () => {
  const catalogo = [t("a", 4, 15), t("b", 10, 15), t("c", 4, 8), t("d", 4, 15, false)];
  it("só tarefas ativas e adequadas à idade", () => {
    for (let dia = 1; dia <= 28; dia++) {
      const r = escolherTarefa(catalogo, { studentId: "s1", dia: `2026-12-${String(dia).padStart(2, "0")}`, idade: 6, recentes: new Set() });
      expect(["a", "c"]).toContain(r!.id);
    }
    expect(escolherTarefa(catalogo, { studentId: "s1", dia: "2026-12-04", idade: 20, recentes: new Set() })).toBeNull();
    expect(escolherTarefa(catalogo, { studentId: "s1", dia: "2026-12-04", idade: null, recentes: new Set() })).toBeNull();
  });
  it("é estável para a mesma criança e dia", () => {
    const e = { studentId: "s1", dia: "2026-12-04", idade: 12, recentes: new Set<string>() };
    expect(escolherTarefa(catalogo, e)!.id).toBe(escolherTarefa(catalogo, e)!.id);
  });
  it("evita as recentes; se só sobraram recentes, repete", () => {
    expect(escolherTarefa(catalogo, { studentId: "s1", dia: "2026-12-04", idade: 12, recentes: new Set(["a"]) })!.id).toBe("b");
    expect(escolherTarefa(catalogo, { studentId: "s1", dia: "2026-12-04", idade: 12, recentes: new Set(["a", "b"]) })!.id).toMatch(/^[ab]$/);
  });
});

describe("dias", () => {
  it("2026-12-04 é sexta (5); terça (2) e sexta (5) são os dias padrão", () => {
    expect(diaDaSemana("2026-12-04")).toBe(5);
    expect(ehDiaDeDesafio([2, 5], "2026-12-04")).toBe(true);
    expect(ehDiaDeDesafio([2, 5], "2026-12-03")).toBe(false);
    expect(ehDiaDeDesafio([], "2026-12-04")).toBe(false);
  });
  it("validade: aberto por 3 dias, só pendente ou concluído", () => {
    expect(desafioAberto("pendente", "2026-12-04", "2026-12-04")).toBe(true);
    expect(desafioAberto("concluido", "2026-12-04", "2026-12-06")).toBe(true);
    expect(desafioAberto("concluido", "2026-12-04", "2026-12-07")).toBe(false);
    expect(desafioAberto("aprovado", "2026-12-04", "2026-12-04")).toBe(false);
    expect(desafioAberto("expirado", "2026-12-04", "2026-12-04")).toBe(false);
  });
});
