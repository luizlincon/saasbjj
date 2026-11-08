import { describe, expect, it } from "vitest";
import {
  incluiHoje,
  periodoDe,
  periodoDoAno,
  periodoDoMes,
  periodoDoMesAnterior,
  periodoPersonalizado,
  rotuloPresencas,
} from "./periodo";

describe("periodoDoMes", () => {
  it("mes_atual_vai_do_dia_1_ao_ultimo", () => {
    expect(periodoDoMes("2026-11-07")).toEqual({ tipo: "mes", inicio: "2026-11-01", fim: "2026-11-30", rotulo: "Novembro de 2026" });
  });
  it("fevereiro_comum_e_bissexto", () => {
    expect(periodoDoMes("2027-02-10").fim).toBe("2027-02-28");
    expect(periodoDoMes("2028-02-10").fim).toBe("2028-02-29");
  });
  it("mes_de_31_dias", () => expect(periodoDoMes("2026-12-31").fim).toBe("2026-12-31"));
});

describe("periodoDoMesAnterior", () => {
  it("mes_anterior_comum", () => {
    expect(periodoDoMesAnterior("2026-11-07")).toEqual({
      tipo: "mes_anterior",
      inicio: "2026-10-01",
      fim: "2026-10-31",
      rotulo: "Outubro de 2026",
    });
  });
  it("em_janeiro_volta_para_dezembro_do_ano_anterior", () => {
    const p = periodoDoMesAnterior("2027-01-15");
    expect([p.inicio, p.fim, p.rotulo]).toEqual(["2026-12-01", "2026-12-31", "Dezembro de 2026"]);
  });
  it("em_marco_pega_fevereiro_com_o_dia_certo", () => {
    expect(periodoDoMesAnterior("2028-03-02").fim).toBe("2028-02-29");
  });
});

describe("periodoDoAno", () => {
  it("ano_inteiro_do_dia_de_hoje", () => {
    expect(periodoDoAno("2026-11-07")).toEqual({ tipo: "ano", inicio: "2026-01-01", fim: "2026-12-31", rotulo: "Ano de 2026" });
  });
});

describe("periodoPersonalizado", () => {
  it("intervalo_valido", () => {
    expect(periodoPersonalizado("2026-10-05", "2026-11-20")).toEqual({
      tipo: "personalizado",
      inicio: "2026-10-05",
      fim: "2026-11-20",
      rotulo: "05/10/2026 a 20/11/2026",
    });
  });
  it("um_dia_so_vale", () => expect(periodoPersonalizado("2026-11-07", "2026-11-07")).not.toBeNull());
  it("inicio_depois_do_fim_e_recusado", () => expect(periodoPersonalizado("2026-11-20", "2026-11-01")).toBeNull());
  it("data_vazia_ou_invalida_e_recusada", () => {
    expect(periodoPersonalizado("", "2026-11-01")).toBeNull();
    expect(periodoPersonalizado("2026-11-01", "")).toBeNull();
    expect(periodoPersonalizado("2026-13-45", "2026-11-01")).toBeNull();
    expect(periodoPersonalizado("amanha", "depois")).toBeNull();
  });
});

describe("periodoDe e incluiHoje", () => {
  it("periodoDe_devolve_cada_tipo", () => {
    expect(periodoDe("mes", "2026-11-07").tipo).toBe("mes");
    expect(periodoDe("mes_anterior", "2026-11-07").tipo).toBe("mes_anterior");
    expect(periodoDe("ano", "2026-11-07").tipo).toBe("ano");
  });
  it("incluiHoje_so_para_periodos_que_contem_o_dia", () => {
    const hoje = "2026-11-07";
    expect(incluiHoje(periodoDoMes(hoje), hoje)).toBe(true);
    expect(incluiHoje(periodoDoAno(hoje), hoje)).toBe(true);
    expect(incluiHoje(periodoDoMesAnterior(hoje), hoje)).toBe(false);
    expect(incluiHoje({ inicio: "2026-11-07", fim: "2026-11-07" }, hoje)).toBe(true);
  });
});

describe("rotuloPresencas", () => {
  it("segue_o_tipo_do_periodo", () => {
    expect(rotuloPresencas("mes")).toBe("Presenças no mês");
    expect(rotuloPresencas("mes_anterior")).toBe("Presenças no mês");
    expect(rotuloPresencas("ano")).toBe("Presenças no ano");
    expect(rotuloPresencas("personalizado")).toBe("Presenças no período");
  });
});
