import { describe, expect, it } from "vitest";
import { lerConfigGeo, lerRegraGraduacao } from "./formularios";

describe("lerConfigGeo", () => {
  it("aceita_numeros_e_arredonda_para_6_casas", () => {
    expect(lerConfigGeo({ latitude: "-23.5505199", longitude: "-46.633308", raio: "150" })).toEqual(
      {
        ok: true,
        valor: { latitude: -23.55052, longitude: -46.633308, geo_radius_m: 150 },
      },
    );
  });
  it("aceita_virgula_decimal", () => {
    expect(
      lerConfigGeo({ latitude: "-23,55052", longitude: "-46,633308", raio: "200" }),
    ).toMatchObject({
      ok: true,
      valor: { latitude: -23.55052, longitude: -46.633308 },
    });
  });
  it("latitude_e_longitude_vazias_desligam_o_check_in", () => {
    expect(lerConfigGeo({ latitude: "", longitude: " ", raio: "150" })).toEqual({
      ok: true,
      valor: { latitude: null, longitude: null, geo_radius_m: 150 },
    });
  });
  it("so_uma_das_duas_preenchida_e_erro", () => {
    const r = lerConfigGeo({ latitude: "-23.5", longitude: "", raio: "150" });
    expect(r.ok).toBe(false);
  });
  it.each([
    ["91", "0"],
    ["-91", "0"],
    ["0", "181"],
    ["0", "-181"],
    ["abc", "0"],
    ["0", "NaN"],
  ])("fora_de_faixa_ou_nao_numerico_%s_%s_e_erro", (latitude, longitude) => {
    expect(lerConfigGeo({ latitude, longitude, raio: "150" }).ok).toBe(false);
  });
  it.each(["19", "2001", "0", "-5", "abc", "", "150.5"])("raio_%s_invalido", (raio) => {
    expect(lerConfigGeo({ latitude: "-23.5", longitude: "-46.6", raio }).ok).toBe(false);
  });
  it("raio_nas_bordas_20_e_2000_vale", () => {
    expect(lerConfigGeo({ latitude: "1", longitude: "1", raio: "20" }).ok).toBe(true);
    expect(lerConfigGeo({ latitude: "1", longitude: "1", raio: "2000" }).ok).toBe(true);
  });
});

describe("lerRegraGraduacao", () => {
  it("inteiros_nao_negativos", () => {
    expect(lerRegraGraduacao({ aulas: "120", meses: "12" })).toEqual({
      ok: true,
      valor: { aulas_para_proxima: 120, meses_minimos: 12 },
    });
    expect(lerRegraGraduacao({ aulas: "0", meses: "0" })).toMatchObject({ ok: true });
  });
  it.each([
    ["-1", "0"],
    ["1.5", "0"],
    ["abc", "0"],
    ["", "0"],
    ["0", ""],
    ["0", "-3"],
  ])("invalido_%s_%s", (aulas, meses) => {
    expect(lerRegraGraduacao({ aulas, meses }).ok).toBe(false);
  });
});
