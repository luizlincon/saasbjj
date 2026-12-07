import { describe, expect, it } from "vitest";
import { itensSorteaveis, numerosParaLiberar, proximaMeta, sortearItem } from "./quest-baus";

const vazio = new Set<number>();

describe("numerosParaLiberar", () => {
  it("libera um baú a cada intervalo de GÁS acumulado", () => {
    expect(
      numerosParaLiberar({
        intervalo: 100,
        saldo: 99,
        existentes: vazio,
        fechados: 0,
        maxGuardados: 5,
      }),
    ).toEqual([]);
    expect(
      numerosParaLiberar({
        intervalo: 100,
        saldo: 100,
        existentes: vazio,
        fechados: 0,
        maxGuardados: 5,
      }),
    ).toEqual([1]);
    expect(
      numerosParaLiberar({
        intervalo: 100,
        saldo: 340,
        existentes: vazio,
        fechados: 0,
        maxGuardados: 5,
      }),
    ).toEqual([1, 2, 3]);
  });

  it("não repete os que já existem (idempotente)", () => {
    expect(
      numerosParaLiberar({
        intervalo: 100,
        saldo: 340,
        existentes: new Set([1, 2, 3]),
        fechados: 0,
        maxGuardados: 5,
      }),
    ).toEqual([]);
    expect(
      numerosParaLiberar({
        intervalo: 100,
        saldo: 340,
        existentes: new Set([1, 2]),
        fechados: 0,
        maxGuardados: 5,
      }),
    ).toEqual([3]);
  });

  it("respeita o limite de baús fechados guardados e libera os menores primeiro", () => {
    expect(
      numerosParaLiberar({
        intervalo: 100,
        saldo: 5000,
        existentes: vazio,
        fechados: 0,
        maxGuardados: 5,
      }),
    ).toEqual([1, 2, 3, 4, 5]);
    // já tem 4 fechados guardados: só cabe mais 1
    expect(
      numerosParaLiberar({
        intervalo: 100,
        saldo: 5000,
        existentes: new Set([1, 2, 3, 4]),
        fechados: 4,
        maxGuardados: 5,
      }),
    ).toEqual([5]);
    // cheio: nada novo até abrir algum
    expect(
      numerosParaLiberar({
        intervalo: 100,
        saldo: 5000,
        existentes: new Set([1, 2, 3, 4, 5]),
        fechados: 5,
        maxGuardados: 5,
      }),
    ).toEqual([]);
  });

  it("baús já abertos contam como existentes e não ocupam vaga de guardados", () => {
    // 1 e 2 já foram abertos (existem, fechados = 0): o 3 e o 4 entram
    expect(
      numerosParaLiberar({
        intervalo: 100,
        saldo: 450,
        existentes: new Set([1, 2]),
        fechados: 0,
        maxGuardados: 5,
      }),
    ).toEqual([3, 4]);
  });

  it("categoria manual (sem intervalo), saldo inválido ou negativo: nada", () => {
    expect(
      numerosParaLiberar({
        intervalo: null,
        saldo: 9999,
        existentes: vazio,
        fechados: 0,
        maxGuardados: 5,
      }),
    ).toEqual([]);
    expect(
      numerosParaLiberar({
        intervalo: 0,
        saldo: 9999,
        existentes: vazio,
        fechados: 0,
        maxGuardados: 5,
      }),
    ).toEqual([]);
    expect(
      numerosParaLiberar({
        intervalo: 100,
        saldo: -50,
        existentes: vazio,
        fechados: 0,
        maxGuardados: 5,
      }),
    ).toEqual([]);
    expect(
      numerosParaLiberar({
        intervalo: 100,
        saldo: Number.NaN,
        existentes: vazio,
        fechados: 0,
        maxGuardados: 5,
      }),
    ).toEqual([]);
  });
});

describe("proximaMeta", () => {
  it("mostra quanto falta para o próximo baú e o andamento dentro do intervalo", () => {
    expect(proximaMeta({ intervalo: 100, saldo: 0, existentes: vazio })).toEqual({
      numero: 1,
      metaGas: 100,
      faltam: 100,
      percentual: 0,
      cheio: false,
    });
    expect(proximaMeta({ intervalo: 100, saldo: 60, existentes: vazio })).toMatchObject({
      numero: 1,
      faltam: 40,
      percentual: 60,
    });
    // já tem o baú 1: a meta agora é 200, e o saldo 130 está 30% do caminho
    expect(proximaMeta({ intervalo: 100, saldo: 130, existentes: new Set([1]) })).toEqual({
      numero: 2,
      metaGas: 200,
      faltam: 70,
      percentual: 30,
      cheio: false,
    });
  });

  it("meta batida mas baú não saiu (guardados demais): cheio, sem 'faltam'", () => {
    expect(
      proximaMeta({ intervalo: 100, saldo: 700, existentes: new Set([1, 2, 3, 4, 5]) }),
    ).toEqual({ numero: 6, metaGas: 600, faltam: 0, percentual: 100, cheio: true });
  });

  it("só chega a 100% quando bate a meta; categoria manual não tem meta", () => {
    expect(proximaMeta({ intervalo: 100, saldo: 99, existentes: vazio })!.percentual).toBe(99);
    expect(proximaMeta({ intervalo: null, saldo: 500, existentes: vazio })).toBeNull();
  });
});

describe("itensSorteaveis", () => {
  const pool = [
    { id: "a", peso: 5 },
    { id: "b", peso: 0 },
    { id: "c", peso: 3 },
  ];
  it("tira os que o aluno já tem e os de peso zero", () => {
    expect(itensSorteaveis(pool, new Set()).map((i) => i.id)).toEqual(["a", "c"]);
    expect(itensSorteaveis(pool, new Set(["a"])).map((i) => i.id)).toEqual(["c"]);
    expect(itensSorteaveis(pool, new Set(["a", "c"]))).toEqual([]);
  });
});

describe("sortearItem", () => {
  const c = [
    { id: "a", peso: 8 },
    { id: "b", peso: 2 },
  ];
  it("escolhe por peso (faixas 0-0.8 e 0.8-1)", () => {
    expect(sortearItem(c, () => 0)).toBe("a");
    expect(sortearItem(c, () => 0.79)).toBe("a");
    expect(sortearItem(c, () => 0.8)).toBe("b");
    expect(sortearItem(c, () => 0.9999)).toBe("b");
  });
  it("aleatório fora de [0,1) não quebra", () => {
    expect(sortearItem(c, () => 1)).toBe("b");
    expect(sortearItem(c, () => -3)).toBe("a");
    expect(sortearItem(c, () => 7)).toBe("b");
  });
  it("sem candidatos ou só peso zero: null", () => {
    expect(sortearItem([])).toBeNull();
    expect(sortearItem([{ id: "x", peso: 0 }])).toBeNull();
  });
  it("com sorteio de verdade, a distribuição acompanha os pesos", () => {
    let a = 0;
    for (let i = 0; i < 4000; i += 1) if (sortearItem(c) === "a") a += 1;
    expect(a / 4000).toBeGreaterThan(0.75);
    expect(a / 4000).toBeLessThan(0.85);
  });
});

describe("codigoDoNome", () => {
  it("tira acento e símbolos e usa hífens (só ASCII)", async () => {
    const { codigoDoNome } = await import("./quest-baus");
    expect(codigoDoNome("Troféu de Evento")).toBe("trofeu-de-evento");
    expect(codigoDoNome("  Baú  Ouro!! ")).toBe("bau-ouro");
    expect(codigoDoNome("???")).toBe("");
  });
});
