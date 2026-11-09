import { beforeEach, describe, expect, it } from "vitest";
import { FRASES, SERIO, _zerarUltimas, ehTelaSeria, sortearFrase, type TipoFrase } from "./funnyMessages";

beforeEach(() => _zerarUltimas());

const TIPOS: TipoFrase[] = ["loading", "loadingDemorado", "naoEncontrada", "erro", "offline", "sessaoExpirada", "semPermissao", "vazio"];

describe("sortearFrase", () => {
  it("nunca repete a mesma frase duas vezes seguidas, mesmo com sorteio viciado", () => {
    for (const tipo of TIPOS.filter((t) => t !== "sessaoExpirada" && t !== "semPermissao")) {
      let anterior = "";
      for (let i = 0; i < 50; i++) {
        const f = sortearFrase(tipo, () => 0); // sempre pediria a primeira
        expect(f).not.toBe(anterior);
        anterior = f;
      }
    }
  });
  it("tipo com uma frase só devolve ela", () => {
    expect(sortearFrase("sessaoExpirada")).toBe(FRASES.sessaoExpirada.frases[0]);
    expect(sortearFrase("sessaoExpirada")).toBe(FRASES.sessaoExpirada.frases[0]);
  });
  it("sorteio nos extremos fica dentro da lista", () => {
    expect(FRASES.loading).toContain(sortearFrase("loading", () => 0.9999));
    expect(FRASES.loading).toContain(sortearFrase("loading", () => 0));
  });
});

describe("conteúdo", () => {
  it("nada agressivo nem deboche", () => {
    const todas = [...FRASES.loading, ...FRASES.loadingDemorado, ...FRASES.naoEncontrada.frases, ...FRASES.erro.frases, ...FRASES.offline.frases, ...FRASES.sessaoExpirada.frases, ...FRASES.semPermissao.frases, ...FRASES.vazio].join(" ").toLowerCase();
    for (const proibida of ["estrangul", "quebr", "machuc", "matar", "morr", "idiota", "burro"]) expect(todas).not.toContain(proibida);
  });
  it("a versão séria não tem humor", () => {
    expect(Object.values(SERIO).join(" ")).not.toMatch(/tatame|luta|guarda|árbitro|jogada/i);
  });
});

describe("ehTelaSeria", () => {
  it.each(["/matricula", "/matricula/", "/regularizacao", "/financeiro", "/inadimplencia", "/segunda-via", "/produtos", "/consorcio/cotas", "/cartaz-matricula"])("%s é séria", (p) => expect(ehTelaSeria(p)).toBe(true));
  it.each(["/", "/painel", "/alunos", "/turmas", "/anuncios", "/auth", "/rota-que-nao-existe"])("%s pode ter humor", (p) => expect(ehTelaSeria(p)).toBe(false));
});
