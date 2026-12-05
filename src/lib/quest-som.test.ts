import { describe, expect, it } from "vitest";
import {
  CHAVE_DO_SOM,
  duracaoDaReceita,
  EVENTOS_DE_SOM,
  GANHO_DO_VOLUME,
  lerConfigDoSom,
  PADRAO_DO_SOM,
  RECEITAS,
  serializarConfigDoSom,
  VOLUMES_DO_SOM,
} from "./quest-som";

describe("configuração do som", () => {
  it("o padrão é DESLIGADO, em volume médio (o som é opcional)", () => {
    expect(PADRAO_DO_SOM).toEqual({ ligado: false, volume: 2 });
    expect(lerConfigDoSom(null)).toEqual(PADRAO_DO_SOM);
    expect(lerConfigDoSom(undefined)).toEqual(PADRAO_DO_SOM);
    expect(lerConfigDoSom("")).toEqual(PADRAO_DO_SOM);
  });

  it("lê o que a pessoa guardou", () => {
    expect(lerConfigDoSom('{"ligado":true,"volume":3}')).toEqual({ ligado: true, volume: 3 });
    expect(lerConfigDoSom('{"ligado":false,"volume":1}')).toEqual({ ligado: false, volume: 1 });
  });

  it("texto quebrado ou fora do esperado NUNCA liga o som por engano", () => {
    for (const ruim of [
      "{quebrado",
      "null",
      "[]",
      '"ligado"',
      '{"ligado":"sim"}',
      '{"ligado":1}',
      '{"ligado":"true"}',
      "123",
    ]) {
      expect(lerConfigDoSom(ruim).ligado).toBe(false);
    }
  });

  it("volume inválido volta ao médio, sem desligar nem ligar o resto", () => {
    expect(lerConfigDoSom('{"ligado":true,"volume":9}')).toEqual({ ligado: true, volume: 2 });
    expect(lerConfigDoSom('{"ligado":true,"volume":"alto"}')).toEqual({ ligado: true, volume: 2 });
    expect(lerConfigDoSom('{"ligado":true,"volume":0}')).toEqual({ ligado: true, volume: 2 });
  });

  it("serializar e ler devolvem o mesmo; serializar limpa valores inválidos", () => {
    for (const ligado of [true, false])
      for (const volume of VOLUMES_DO_SOM)
        expect(lerConfigDoSom(serializarConfigDoSom({ ligado, volume }))).toEqual({
          ligado,
          volume,
        });
    expect(lerConfigDoSom(serializarConfigDoSom({ ligado: true, volume: 7 as never }))).toEqual({
      ligado: true,
      volume: 2,
    });
  });

  it("a chave de armazenamento é a do Quest", () => {
    expect(CHAVE_DO_SOM).toBe("checkmat-quest:som");
  });

  it("os volumes crescem e o mais alto continua suave (nunca assusta)", () => {
    expect(GANHO_DO_VOLUME[1]).toBeLessThan(GANHO_DO_VOLUME[2]);
    expect(GANHO_DO_VOLUME[2]).toBeLessThan(GANHO_DO_VOLUME[3]);
    expect(GANHO_DO_VOLUME[3]).toBeLessThanOrEqual(0.25);
    expect(GANHO_DO_VOLUME[1]).toBeGreaterThan(0);
  });
});

describe("receitas de som", () => {
  it("todo acontecimento tem a sua receita, e só eles", () => {
    expect(Object.keys(RECEITAS).sort()).toEqual([...EVENTOS_DE_SOM].sort());
  });

  it("cada nota é audível, bem formada e dentro de um ganho seguro", () => {
    for (const evento of EVENTOS_DE_SOM) {
      expect(RECEITAS[evento].length).toBeGreaterThan(0);
      for (const nota of RECEITAS[evento]) {
        expect(nota.freq).toBeGreaterThanOrEqual(100);
        expect(nota.freq).toBeLessThanOrEqual(4000);
        expect(nota.inicio).toBeGreaterThanOrEqual(0);
        expect(nota.duracao).toBeGreaterThan(0);
        expect(nota.ganho).toBeGreaterThan(0);
        expect(nota.ganho).toBeLessThanOrEqual(1);
        expect(["sine", "triangle", "square"]).toContain(nota.tipo);
      }
    }
  });

  it("os sons são curtos (menos de 1,6 s): sinais, não música", () => {
    for (const evento of EVENTOS_DE_SOM)
      expect(duracaoDaReceita(RECEITAS[evento])).toBeLessThan(1.6);
  });

  it("o baú balançando dura quase o mesmo que a animação (cerca de 1,2 s)", () => {
    expect(duracaoDaReceita(RECEITAS.bau_abrindo)).toBeGreaterThan(1.0);
    expect(duracaoDaReceita(RECEITAS.bau_abrindo)).toBeLessThanOrEqual(1.3);
  });

  it("duracaoDaReceita vai do começo da primeira ao fim da última nota", () => {
    expect(duracaoDaReceita([])).toBe(0);
    expect(
      duracaoDaReceita([
        { freq: 440, inicio: 0.5, duracao: 0.25, tipo: "sine", ganho: 1 },
        { freq: 440, inicio: 0, duracao: 0.1, tipo: "sine", ganho: 1 },
      ]),
    ).toBeCloseTo(0.75);
  });
});
