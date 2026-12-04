import { describe, expect, it } from "vitest";
import {
  descreverEvolucao,
  mensagemErroGeolocalizacao,
  MENSAGEM_SEM_GEOLOCALIZACAO,
  passosDaLocalizacao,
} from "./exibicao";
import type { Evolucao } from "./evolucao";

const EV: Evolucao = {
  aulasFeitas: 60,
  aulasNecessarias: 120,
  percentual: 50,
  mesesDesdeUltima: 8,
  mesesMinimosOk: true,
  proximaFaixa: "azul",
  pronto: false,
};

describe("descreverEvolucao", () => {
  it("mostra_aulas_feitas_de_necessarias_e_quantas_faltam", () => {
    expect(descreverEvolucao(EV)).toEqual({
      temMeta: true,
      proximaFaixa: "azul",
      aulas: "60 de 120 aulas",
      situacao: "Faltam 60 aulas para a faixa azul.",
      pronto: false,
      percentual: 50,
    });
  });

  it("singular_quando_falta_uma_aula", () => {
    const d = descreverEvolucao({ ...EV, aulasFeitas: 119, percentual: 99 });
    expect(d.situacao).toBe("Falta 1 aula para a faixa azul.");
  });

  it("aulas_cumpridas_mas_tempo_minimo_nao", () => {
    const d = descreverEvolucao({
      ...EV,
      aulasFeitas: 130,
      percentual: 100,
      mesesMinimosOk: false,
    });
    expect(d.situacao).toMatch(/aulas cumpridas/i);
    expect(d.situacao).toMatch(/tempo m[ií]nimo/i);
    expect(d.pronto).toBe(false);
  });

  it("pronto_avisa_que_pode_ser_avaliado", () => {
    const d = descreverEvolucao({ ...EV, aulasFeitas: 120, percentual: 100, pronto: true });
    expect(d.pronto).toBe(true);
    expect(d.situacao).toMatch(/pronto/i);
    expect(d.situacao).toMatch(/azul/);
  });

  it("sem_meta_so_mostra_as_aulas_feitas", () => {
    const d = descreverEvolucao({
      ...EV,
      aulasNecessarias: null,
      percentual: 0,
      proximaFaixa: null,
    });
    expect(d).toMatchObject({
      temMeta: false,
      aulas: "60 aulas",
      situacao: null,
      proximaFaixa: null,
    });
  });

  it("uma_aula_no_singular_sem_meta", () => {
    expect(descreverEvolucao({ ...EV, aulasFeitas: 1, aulasNecessarias: null }).aulas).toBe(
      "1 aula",
    );
  });
});

describe("mensagemErroGeolocalizacao", () => {
  it("permissao_negada", () => {
    expect(mensagemErroGeolocalizacao(1)).toMatch(/permiss[aã]o/i);
  });
  it("posicao_indisponivel", () => {
    expect(mensagemErroGeolocalizacao(2)).toMatch(/GPS|indispon[ií]vel/i);
  });
  it("tempo_esgotado", () => {
    expect(mensagemErroGeolocalizacao(3)).toMatch(/demorou/i);
  });
  it("codigo_desconhecido_tem_texto_generico", () => {
    expect(mensagemErroGeolocalizacao(undefined)).toMatch(/localiza/i);
    expect(mensagemErroGeolocalizacao(99)).toMatch(/localiza/i);
  });
  it("navegador_sem_suporte", () => {
    expect(MENSAGEM_SEM_GEOLOCALIZACAO).toMatch(/n[aã]o oferece/i);
  });
});

describe("passosDaLocalizacao", () => {
  it("só ajuda nos erros que o aluno resolve (negada e indisponível)", () => {
    expect(passosDaLocalizacao(1, "ios").length).toBe(3);
    expect(passosDaLocalizacao(2, "android").length).toBe(3);
    expect(passosDaLocalizacao(3, "ios")).toEqual([]);
    expect(passosDaLocalizacao(undefined, "android")).toEqual([]);
  });
  it("o roteiro muda conforme o aparelho", () => {
    expect(passosDaLocalizacao(1, "ios")[0]).toContain("Ajustes");
    expect(passosDaLocalizacao(1, "android")[0]).toContain("Localização (GPS)");
    expect(passosDaLocalizacao(1, "outro")[0]).toContain("localização do aparelho");
  });
});