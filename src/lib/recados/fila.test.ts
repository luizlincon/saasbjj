import { describe, expect, it } from "vitest";
import {
  CHAVE_SESSAO,
  lerVistosNaSessao,
  montarFila,
  registrarVistoNaSessao,
  type RecadoPendente,
} from "./fila";

const p = (id: string, umaVez = false): RecadoPendente => ({
  id,
  titulo: `T${id}`,
  mensagem: `M${id}`,
  umaVez,
});

function storageFalso(inicial: Record<string, string> = {}) {
  const dados = { ...inicial };
  return {
    dados,
    getItem: (k: string) => dados[k] ?? null,
    setItem: (k: string, v: string) => {
      dados[k] = v;
    },
  };
}

const storageQueExplode = {
  getItem: () => {
    throw new Error("bloqueado");
  },
  setItem: () => {
    throw new Error("cheio");
  },
};

describe("montarFila", () => {
  it("mantém a ordem recebida quando nada foi visto", () => {
    expect(montarFila([p("a"), p("b")], new Set()).map((r) => r.id)).toEqual(["a", "b"]);
  });

  it("tira os já mostrados nesta sessão (com ou sem uma_vez)", () => {
    const fila = montarFila([p("a"), p("b", true), p("c")], new Set(["a", "b"]));
    expect(fila.map((r) => r.id)).toEqual(["c"]);
  });

  it("fila vazia devolve vazia", () => {
    expect(montarFila([], new Set(["a"]))).toEqual([]);
  });
});

describe("lerVistosNaSessao", () => {
  it("lê os ids guardados", () => {
    const s = storageFalso({ [CHAVE_SESSAO]: JSON.stringify(["a", "b"]) });
    expect([...lerVistosNaSessao(s)]).toEqual(["a", "b"]);
  });

  it("storage vazio ou ausente devolve conjunto vazio", () => {
    expect(lerVistosNaSessao(storageFalso()).size).toBe(0);
    expect(lerVistosNaSessao(null).size).toBe(0);
  });

  it("conteúdo corrompido devolve vazio, sem lançar", () => {
    expect(lerVistosNaSessao(storageFalso({ [CHAVE_SESSAO]: "{nao-json" })).size).toBe(0);
    expect(lerVistosNaSessao(storageFalso({ [CHAVE_SESSAO]: JSON.stringify({ a: 1 }) })).size).toBe(
      0,
    );
  });

  it("ignora itens que não são texto", () => {
    const s = storageFalso({ [CHAVE_SESSAO]: JSON.stringify(["a", 3, null]) });
    expect([...lerVistosNaSessao(s)]).toEqual(["a"]);
  });

  it("storage que lança não quebra", () => {
    expect(lerVistosNaSessao(storageQueExplode).size).toBe(0);
  });
});

describe("registrarVistoNaSessao", () => {
  it("acrescenta sem perder os anteriores e sem duplicar", () => {
    const s = storageFalso({ [CHAVE_SESSAO]: JSON.stringify(["a"]) });
    registrarVistoNaSessao(s, "b");
    registrarVistoNaSessao(s, "b");
    expect(JSON.parse(s.dados[CHAVE_SESSAO] as string)).toEqual(["a", "b"]);
  });

  it("storage que lança não quebra", () => {
    expect(() => registrarVistoNaSessao(storageQueExplode, "a")).not.toThrow();
    expect(() => registrarVistoNaSessao(null, "a")).not.toThrow();
  });
});
