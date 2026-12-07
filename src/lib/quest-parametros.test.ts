import { describe, expect, it } from "vitest";
import {
  normalizarParametros,
  paraLinhaDoBanco,
  PARAMETROS_PADRAO,
  problemasDosParametros,
  TEMPORADAS_ACEITAS,
} from "./quest-parametros";

describe("normalizarParametros", () => {
  it("sem linha (migration não aplicada, tabela vazia): tudo no padrão", () => {
    expect(normalizarParametros(null)).toEqual(PARAMETROS_PADRAO);
    expect(normalizarParametros(undefined)).toEqual(PARAMETROS_PADRAO);
    expect(normalizarParametros({})).toEqual(PARAMETROS_PADRAO);
  });

  it("os padrões são os valores que o jogo já usava (nada muda sozinho)", () => {
    expect(PARAMETROS_PADRAO).toEqual({
      gasPorPresenca: 10,
      mesesPorCiclo: 4,
      temporadaMeses: 4,
      rankingTamanho: 10,
      rankingKidsAtivo: true,
    });
  });

  it("lê uma linha válida do banco", () => {
    expect(
      normalizarParametros({
        gas_por_presenca: 15,
        meses_por_ciclo: 3,
        temporada_meses: 6,
        ranking_tamanho: 20,
        ranking_kids_ativo: false,
      }),
    ).toEqual({
      gasPorPresenca: 15,
      mesesPorCiclo: 3,
      temporadaMeses: 6,
      rankingTamanho: 20,
      rankingKidsAtivo: false,
    });
  });

  it("valor fora do limite, não inteiro ou do tipo errado volta ao padrão, campo a campo", () => {
    const r = normalizarParametros({
      gas_por_presenca: 0,
      meses_por_ciclo: 13,
      temporada_meses: 5,
      ranking_tamanho: 4,
      ranking_kids_ativo: "sim",
    });
    expect(r).toEqual(PARAMETROS_PADRAO);
    expect(normalizarParametros({ gas_por_presenca: 2.5 }).gasPorPresenca).toBe(10);
    expect(normalizarParametros({ gas_por_presenca: "abc" }).gasPorPresenca).toBe(10);
    expect(normalizarParametros({ gas_por_presenca: 20, meses_por_ciclo: 99 })).toMatchObject({
      gasPorPresenca: 20,
      mesesPorCiclo: 4,
    });
  });

  it("número em texto (como alguns bancos devolvem) é aceito se for válido", () => {
    expect(normalizarParametros({ gas_por_presenca: "12" }).gasPorPresenca).toBe(12);
    expect(normalizarParametros({ gas_por_presenca: "" }).gasPorPresenca).toBe(10);
  });

  it("temporada só com durações que dividem o ano", () => {
    for (const m of TEMPORADAS_ACEITAS)
      expect(normalizarParametros({ temporada_meses: m }).temporadaMeses).toBe(m);
    for (const m of [1, 2, 5, 7, 8, 24])
      expect(normalizarParametros({ temporada_meses: m }).temporadaMeses).toBe(4);
  });
});

describe("paraLinhaDoBanco", () => {
  it("é o inverso de normalizarParametros", () => {
    const p = {
      gasPorPresenca: 25,
      mesesPorCiclo: 6,
      temporadaMeses: 3,
      rankingTamanho: 30,
      rankingKidsAtivo: false,
    };
    expect(normalizarParametros(paraLinhaDoBanco(p))).toEqual(p);
  });
});

describe("problemasDosParametros", () => {
  it("sem problemas nos padrões", () => {
    expect(problemasDosParametros(PARAMETROS_PADRAO)).toEqual([]);
  });

  it("aponta cada valor inválido em português", () => {
    const erros = problemasDosParametros({
      gasPorPresenca: 0,
      mesesPorCiclo: 20,
      temporadaMeses: 5,
      rankingTamanho: 2,
      rankingKidsAtivo: true,
    });
    expect(erros).toHaveLength(4);
    expect(erros[0]).toContain("GÁS por presença");
    expect(erros[1]).toContain("ciclo");
    expect(erros[2]).toContain("temporada");
    expect(erros[3]).toContain("ranking");
  });

  it("limites exatos são aceitos", () => {
    expect(
      problemasDosParametros({
        gasPorPresenca: 1,
        mesesPorCiclo: 1,
        temporadaMeses: 3,
        rankingTamanho: 5,
        rankingKidsAtivo: false,
      }),
    ).toEqual([]);
    expect(
      problemasDosParametros({
        gasPorPresenca: 100,
        mesesPorCiclo: 12,
        temporadaMeses: 12,
        rankingTamanho: 50,
        rankingKidsAtivo: true,
      }),
    ).toEqual([]);
  });
});
