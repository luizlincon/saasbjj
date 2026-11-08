import { describe, expect, it } from "vitest";
import { calcularEvolucao, mesesCompletosEntre, presencasNoAno, proximaFaixa } from "./evolucao";

describe("proximaFaixa", () => {
  it.each([
    ["branca", "azul"],
    ["cinza_e_branca", "cinza"],
    ["cinza", "cinza_e_preta"],
    ["cinza_e_preta", "amarela_e_branca"],
    ["amarela_e_branca", "amarela"],
    ["amarela", "amarela_e_preta"],
    ["amarela_e_preta", "laranja_e_branca"],
    ["laranja_e_branca", "laranja"],
    ["laranja", "laranja_e_preta"],
    ["laranja_e_preta", "verde_e_branca"],
    ["verde_e_branca", "verde"],
    ["verde", "verde_e_preta"],
    ["verde_e_preta", "azul"],
    ["azul", "roxa"],
    ["roxa", "marrom"],
    ["marrom", "preta"],
    ["preta", null],
  ] as const)("de_%s_vai_para_%s", (atual, esperada) => {
    expect(proximaFaixa(atual)).toBe(esperada);
  });

  it("branca_infantil_vai_para_cinza_e_branca", () => {
    expect(proximaFaixa("branca", true)).toBe("cinza_e_branca");
    expect(proximaFaixa("branca", false)).toBe("azul");
  });
});

describe("mesesCompletosEntre", () => {
  it("mesmo_dia_do_mes_seguinte_e_1_mes", () => {
    expect(mesesCompletosEntre("2026-01-15", "2026-02-15")).toBe(1);
  });
  it("sem_passar_do_dia_nao_fecha_o_mes", () => {
    expect(mesesCompletosEntre("2026-01-31", "2026-02-28")).toBe(0);
    expect(mesesCompletosEntre("2026-01-15", "2026-02-14")).toBe(0);
  });
  it("atravessa_o_ano", () => {
    expect(mesesCompletosEntre("2025-11-10", "2026-02-10")).toBe(3);
    expect(mesesCompletosEntre("2025-01-01", "2026-01-01")).toBe(12);
  });
  it("data_futura_ou_igual_nao_da_negativo", () => {
    expect(mesesCompletosEntre("2026-05-01", "2026-05-01")).toBe(0);
    expect(mesesCompletosEntre("2026-06-01", "2026-05-01")).toBe(0);
  });
});

const BASE = {
  belt: "branca" as const,
  degree: 0,
  inicioISO: "2025-01-10",
  ultimaGraduacaoISO: null,
  presencasDesdeUltima: 60,
  regra: { aulas_para_proxima: 120, meses_minimos: 12 },
  hojeISO: "2026-11-03",
};

describe("calcularEvolucao", () => {
  it("meio_do_caminho_calcula_percentual_e_proxima_faixa", () => {
    expect(calcularEvolucao(BASE)).toEqual({
      aulasFeitas: 60,
      aulasNecessarias: 120,
      percentual: 50,
      mesesDesdeUltima: 21,
      mesesMinimosOk: true,
      proximaFaixa: "azul",
      pronto: false,
    });
  });

  it("pronto_quando_aulas_e_meses_batem", () => {
    const r = calcularEvolucao({ ...BASE, presencasDesdeUltima: 120 });
    expect(r).toMatchObject({ percentual: 100, pronto: true });
  });

  it("aulas_de_sobra_mas_meses_faltando_nao_esta_pronto", () => {
    const r = calcularEvolucao({
      ...BASE,
      ultimaGraduacaoISO: "2026-06-01",
      presencasDesdeUltima: 200,
    });
    expect(r).toMatchObject({
      percentual: 100,
      mesesDesdeUltima: 5,
      mesesMinimosOk: false,
      pronto: false,
    });
  });

  it("percentual_nunca_passa_de_100_nem_arredonda_para_cima_antes_da_hora", () => {
    expect(calcularEvolucao({ ...BASE, presencasDesdeUltima: 500 }).percentual).toBe(100);
    expect(calcularEvolucao({ ...BASE, presencasDesdeUltima: 119 }).percentual).toBe(99);
  });

  it("referencia_de_tempo_e_a_ultima_graduacao_quando_existe", () => {
    const r = calcularEvolucao({ ...BASE, ultimaGraduacaoISO: "2026-10-03" });
    expect(r.mesesDesdeUltima).toBe(1);
  });

  it("contagem_negativa_vira_zero", () => {
    expect(calcularEvolucao({ ...BASE, presencasDesdeUltima: -3 })).toMatchObject({
      aulasFeitas: 0,
      percentual: 0,
    });
  });

  it("sem_regra_nao_ha_meta_nem_pronto", () => {
    expect(calcularEvolucao({ ...BASE, regra: null })).toMatchObject({
      aulasFeitas: 60,
      aulasNecessarias: null,
      percentual: 0,
      pronto: false,
      proximaFaixa: "azul",
    });
  });

  it("aulas_para_proxima_zero_e_o_mesmo_que_sem_regra", () => {
    expect(
      calcularEvolucao({ ...BASE, regra: { aulas_para_proxima: 0, meses_minimos: 0 } }),
    ).toMatchObject({ aulasNecessarias: null, percentual: 0, pronto: false });
  });

  it("faixa_vermelha_nao_tem_proxima_nem_meta", () => {
    expect(calcularEvolucao({ ...BASE, belt: "vermelha" })).toMatchObject({
      proximaFaixa: null,
      aulasNecessarias: null,
      percentual: 0,
      pronto: false,
    });
  });
});

describe("presencasNoAno", () => {
  it("conta_dias_distintos_so_do_ano_civil_de_hoje", () => {
    const datas = ["2025-12-31", "2026-01-01", "2026-01-01", "2026-05-10", "2026-11-03"];
    expect(presencasNoAno(datas, "2026-11-03")).toBe(3);
  });
  it("lista_vazia_e_zero", () => {
    expect(presencasNoAno([], "2026-11-03")).toBe(0);
  });
});
