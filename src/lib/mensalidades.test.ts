import { describe, expect, it } from "vitest";
import {
  antecedenciaDoCiclo,
  deveGerar,
  diasEntre,
  passoEmMeses,
  proximoVencimento,
  proximoVencimentoApos,
  rotuloCompetencia,
} from "./mensalidades";

describe("passoEmMeses", () => {
  it("mensal_semestral_e_anual", () => {
    expect(passoEmMeses("mensal")).toBe(1);
    expect(passoEmMeses("semestral")).toBe(6);
    expect(passoEmMeses("anual")).toBe(12);
  });
  it("ciclo_desconhecido_cai_em_mensal", () => {
    expect(passoEmMeses("quinzenal")).toBe(1);
  });
});

describe("proximoVencimento", () => {
  it("mes_seguinte_no_mesmo_dia", () => {
    expect(proximoVencimento("2026-11-10", 10, 1)).toBe("2026-12-10");
  });
  it("vira_o_ano", () => {
    expect(proximoVencimento("2026-12-10", 10, 1)).toBe("2027-01-10");
  });
  it("dia_31_em_fevereiro_vira_ultimo_dia_e_volta_a_31_em_marco", () => {
    expect(proximoVencimento("2027-01-31", 31, 1)).toBe("2027-02-28");
    expect(proximoVencimento("2027-02-28", 31, 1)).toBe("2027-03-31");
  });
  it("ano_bissexto", () => {
    expect(proximoVencimento("2028-01-30", 30, 1)).toBe("2028-02-29");
  });
  it("semestral_soma_6_meses", () => {
    expect(proximoVencimento("2026-11-10", 10, 6)).toBe("2027-05-10");
  });
  it("anual_soma_12_meses", () => {
    expect(proximoVencimento("2026-11-10", 10, 12)).toBe("2027-11-10");
  });
  it("usa_o_dia_da_matricula_e_nao_o_do_ultimo_vencimento", () => {
    // 1ª cobrança vencia dia 28 por causa de fevereiro; a matrícula é dia 30.
    expect(proximoVencimento("2027-02-28", 30, 1)).toBe("2027-03-30");
  });
});

describe("diasEntre", () => {
  it("positivo_zero_e_negativo", () => {
    expect(diasEntre("2026-11-07", "2026-11-17")).toBe(10);
    expect(diasEntre("2026-11-07", "2026-11-07")).toBe(0);
    expect(diasEntre("2026-11-07", "2026-11-01")).toBe(-6);
  });
  it("atravessa_mes_e_ano", () => {
    expect(diasEntre("2026-12-25", "2027-01-05")).toBe(11);
  });
});

describe("deveGerar", () => {
  it("gera_quando_faltam_10_dias_ou_menos", () => {
    expect(deveGerar("2026-11-17", "2026-11-07", 10)).toBe(true);
    expect(deveGerar("2026-11-12", "2026-11-07", 10)).toBe(true);
  });
  it("nao_gera_cedo_demais", () => {
    expect(deveGerar("2026-11-18", "2026-11-07", 10)).toBe(false);
  });
  it("vencimento_ja_passado_conta_como_devido_para_o_chamador_decidir", () => {
    expect(deveGerar("2026-11-01", "2026-11-07", 10)).toBe(true);
  });
});

describe("rotuloCompetencia", () => {
  it("mes_e_ano", () => {
    expect(rotuloCompetencia("2026-12-10")).toBe("12/2026");
    expect(rotuloCompetencia("2027-01-05")).toBe("01/2027");
  });
});

describe("antecedenciaDoCiclo", () => {
  it("mensal_usa_o_padrao_e_semestral_e_anual_mostram_o_ciclo_todo", () => {
    expect(antecedenciaDoCiclo("mensal")).toBe(10);
    expect(antecedenciaDoCiclo("mensal", 7)).toBe(7);
    expect(antecedenciaDoCiclo("semestral")).toBeGreaterThanOrEqual(182);
    expect(antecedenciaDoCiclo("anual")).toBeGreaterThanOrEqual(365);
  });
});

describe("proximoVencimentoApos", () => {
  it("hoje_vale_se_for_o_dia", () => expect(proximoVencimentoApos("2026-11-15", 15)).toBe("2026-11-15"));
  it("dia_ainda_nao_chegou_fica_no_mes", () => expect(proximoVencimentoApos("2026-11-08", 15)).toBe("2026-11-15"));
  it("dia_que_passou_vai_para_o_mes_seguinte", () => expect(proximoVencimentoApos("2026-11-20", 15)).toBe("2026-12-15"));
  it("dia_31_em_mes_curto_cai_no_ultimo_dia", () => expect(proximoVencimentoApos("2026-02-10", 31)).toBe("2026-02-28"));
  it("virada_de_ano", () => expect(proximoVencimentoApos("2026-12-20", 5)).toBe("2027-01-05"));
});
