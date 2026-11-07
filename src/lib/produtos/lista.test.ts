import { describe, expect, it } from "vitest";
import {
  alternarTodos,
  contarPorStatus,
  emLotes,
  filtrarPorNome,
  lerEmLotes,
  lerTodasAsPaginas,
} from "./lista";

const alunos = [
  { id: "1", full_name: "João da Silva" },
  { id: "2", full_name: "Joana Pereira" },
  { id: "3", full_name: "Ângela Souza" },
];

describe("filtrarPorNome", () => {
  it("sem_busca_devolve_todos", () => {
    expect(filtrarPorNome(alunos, "")).toEqual(alunos);
    expect(filtrarPorNome(alunos, "   ")).toEqual(alunos);
  });

  it("ignora_maiusculas_e_acentos", () => {
    expect(filtrarPorNome(alunos, "joao").map((a) => a.id)).toEqual(["1"]);
    expect(filtrarPorNome(alunos, "ANGELA").map((a) => a.id)).toEqual(["3"]);
    expect(filtrarPorNome(alunos, "jo").map((a) => a.id)).toEqual(["1", "2"]);
  });

  it("todas_as_palavras_precisam_aparecer_em_qualquer_ordem", () => {
    expect(filtrarPorNome(alunos, "silva joao").map((a) => a.id)).toEqual(["1"]);
    expect(filtrarPorNome(alunos, "joao pereira")).toEqual([]);
  });
});

describe("alternarTodos", () => {
  it("adiciona_os_filtrados_sem_perder_os_ja_selecionados_de_fora_do_filtro", () => {
    const r = alternarTodos(new Set(["9"]), ["1", "2"], true);
    expect([...r].sort()).toEqual(["1", "2", "9"]);
  });

  it("remove_so_os_filtrados", () => {
    const r = alternarTodos(new Set(["1", "2", "9"]), ["1", "2"], false);
    expect([...r]).toEqual(["9"]);
  });

  it("nao_altera_o_conjunto_original", () => {
    const original = new Set(["1"]);
    alternarTodos(original, ["2"], true);
    expect([...original]).toEqual(["1"]);
  });
});

describe("contarPorStatus", () => {
  it("conta_por_status", () => {
    expect(contarPorStatus([{ status: "a" }, { status: "b" }, { status: "a" }])).toEqual({
      a: 2,
      b: 1,
    });
    expect(contarPorStatus([])).toEqual({});
  });
});

describe("emLotes", () => {
  it("divide_em_lotes_de_no_maximo_o_tamanho", () => {
    const ids = Array.from({ length: 250 }, (_, i) => String(i));
    const lotes = emLotes(ids, 100);
    expect(lotes.map((l) => l.length)).toEqual([100, 100, 50]);
    expect(lotes.flat()).toEqual(ids);
  });

  it("lista_vazia_nao_gera_lotes", () => {
    expect(emLotes([], 100)).toEqual([]);
  });
});

describe("lerTodasAsPaginas", () => {
  const pagina = (n: number) => Array.from({ length: n }, (_, i) => ({ i }));

  it("le_pagina_a_pagina_ate_vir_menos_que_o_tamanho", async () => {
    const respostas = [pagina(1000), pagina(1000), pagina(5)];
    const intervalos: Array<[number, number]> = [];
    const todas = await lerTodasAsPaginas(async (de, ate) => {
      intervalos.push([de, ate]);
      return { data: respostas.shift() ?? [], error: null };
    });
    expect(todas).toHaveLength(2005);
    expect(intervalos).toEqual([
      [0, 999],
      [1000, 1999],
      [2000, 2999],
    ]);
  });

  it("pagina_cheia_seguida_de_vazia_para", async () => {
    const respostas = [pagina(1000), pagina(0)];
    let chamadas = 0;
    const todas = await lerTodasAsPaginas(async () => {
      chamadas++;
      return { data: respostas.shift() ?? [], error: null };
    });
    expect(todas).toHaveLength(1000);
    expect(chamadas).toBe(2);
  });

  it("erro_da_consulta_e_lancado", async () => {
    await expect(
      lerTodasAsPaginas(async () => ({ data: null, error: new Error("rls") })),
    ).rejects.toThrow("rls");
  });
});

describe("alternarTodos com limite", () => {
  it("marca_ate_o_limite_e_ignora_o_excedente", () => {
    const r = alternarTodos(new Set(["9"]), ["1", "2", "3", "4"], true, 3);
    expect(r.size).toBe(3);
    expect(r.has("9")).toBe(true);
    expect([...r]).toEqual(["9", "1", "2"]);
  });

  it("desmarcar_ignora_o_limite", () => {
    expect([...alternarTodos(new Set(["1", "2"]), ["1"], false, 1)]).toEqual(["2"]);
  });
});

describe("lerEmLotes", () => {
  it("consulta_100_ids_por_vez_e_junta_as_linhas", async () => {
    const ids = Array.from({ length: 250 }, (_, i) => `s${i}`);
    const tamanhos: number[] = [];
    const linhas = await lerEmLotes<{ id: string }>(ids, async (lote) => {
      tamanhos.push(lote.length);
      return { data: lote.map((id) => ({ id })), error: null };
    });
    expect(tamanhos).toEqual([100, 100, 50]);
    expect(linhas.map((l) => l.id)).toEqual(ids);
  });

  it("erro_em_qualquer_lote_e_lancado", async () => {
    await expect(
      lerEmLotes(["a"], async () => ({ data: null, error: new Error("falhou") })),
    ).rejects.toThrow("falhou");
  });

  it("sem_ids_nao_consulta", async () => {
    let chamadas = 0;
    await lerEmLotes([], async () => {
      chamadas++;
      return { data: [], error: null };
    });
    expect(chamadas).toBe(0);
  });
});
