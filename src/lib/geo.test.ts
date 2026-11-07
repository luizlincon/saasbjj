import { describe, expect, it } from "vitest";
import { PRECISAO_MAXIMA_M, avaliarCheckinGeo, distanciaMetros } from "./geo";

const ACADEMIA = { latitude: -23.55052, longitude: -46.633308, raioM: 150 };

/** ~111_195 m por grau de latitude: deslocamento exato em metros ao norte. */
const aoNorte = (metros: number) => ({
  latitude: ACADEMIA.latitude + metros / 111_194.93,
  longitude: ACADEMIA.longitude,
});

describe("distanciaMetros", () => {
  it("mesmo_ponto_e_zero", () => {
    expect(distanciaMetros(ACADEMIA, ACADEMIA)).toBe(0);
  });
  it("um_grau_de_latitude_tem_cerca_de_111_km", () => {
    const d = distanciaMetros({ latitude: 0, longitude: 0 }, { latitude: 1, longitude: 0 });
    expect(d).toBeGreaterThan(111_000);
    expect(d).toBeLessThan(111_400);
  });
  it("sao_paulo_ao_rio_da_cerca_de_360_km", () => {
    const d = distanciaMetros(
      { latitude: -23.5505, longitude: -46.6333 },
      { latitude: -22.9068, longitude: -43.1729 },
    );
    expect(d / 1000).toBeGreaterThan(350);
    expect(d / 1000).toBeLessThan(370);
  });
  it("e_simetrica", () => {
    const a = { latitude: -23.5, longitude: -46.6 };
    const b = { latitude: -23.6, longitude: -46.7 };
    expect(distanciaMetros(a, b)).toBeCloseTo(distanciaMetros(b, a), 6);
  });
});

describe("avaliarCheckinGeo", () => {
  const ponto = (
    extra: Partial<{ latitude: number; longitude: number; precisaoM: number }> = {},
  ) => ({
    ...ACADEMIA,
    precisaoM: 20,
    ...extra,
  });

  it("dentro_do_raio_aceita_e_devolve_a_distancia", () => {
    const r = avaliarCheckinGeo({ academia: ACADEMIA, ponto: { ...aoNorte(80), precisaoM: 20 } });
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.distanciaM).toBeGreaterThan(79);
  });

  it("fora_do_raio_recusa", () => {
    const r = avaliarCheckinGeo({ academia: ACADEMIA, ponto: { ...aoNorte(500), precisaoM: 20 } });
    expect(r).toEqual({ ok: false, motivo: "fora_do_raio" });
  });

  it("raio_exato_e_aceito_e_um_pouco_alem_e_recusado", () => {
    const exato = { ...ACADEMIA, raioM: distanciaMetros(ACADEMIA, aoNorte(150)) };
    expect(
      avaliarCheckinGeo({ academia: exato, ponto: { ...aoNorte(150), precisaoM: 10 } }).ok,
    ).toBe(true);
    const menor = { ...exato, raioM: exato.raioM - 0.01 };
    expect(
      avaliarCheckinGeo({ academia: menor, ponto: { ...aoNorte(150), precisaoM: 10 } }),
    ).toEqual({
      ok: false,
      motivo: "fora_do_raio",
    });
  });

  it("precisao_100_passa_e_101_e_recusada", () => {
    expect(PRECISAO_MAXIMA_M).toBe(100);
    expect(avaliarCheckinGeo({ academia: ACADEMIA, ponto: ponto({ precisaoM: 100 }) }).ok).toBe(
      true,
    );
    expect(avaliarCheckinGeo({ academia: ACADEMIA, ponto: ponto({ precisaoM: 101 }) })).toEqual({
      ok: false,
      motivo: "precisao_ruim",
    });
  });

  it("precisao_invalida_conta_como_ruim", () => {
    for (const precisaoM of [Number.NaN, -1, Number.POSITIVE_INFINITY]) {
      expect(avaliarCheckinGeo({ academia: ACADEMIA, ponto: ponto({ precisaoM }) })).toEqual({
        ok: false,
        motivo: "precisao_ruim",
      });
    }
  });

  it("sem_academia_configurada_recusa", () => {
    expect(avaliarCheckinGeo({ academia: null, ponto: ponto() })).toEqual({
      ok: false,
      motivo: "sem_configuracao",
    });
  });

  it("raio_invalido_na_configuracao_conta_como_sem_configuracao", () => {
    for (const raioM of [0, -5, Number.NaN]) {
      expect(avaliarCheckinGeo({ academia: { ...ACADEMIA, raioM }, ponto: ponto() })).toEqual({
        ok: false,
        motivo: "sem_configuracao",
      });
    }
  });

  it("coordenadas_do_ponto_fora_de_faixa_ou_nan_sao_invalidas", () => {
    const casos = [
      { latitude: 90.0001 },
      { latitude: -90.0001 },
      { longitude: 180.0001 },
      { longitude: -180.0001 },
      { latitude: Number.NaN },
      { longitude: Number.NaN },
      { latitude: Number.POSITIVE_INFINITY },
    ];
    for (const caso of casos) {
      expect(avaliarCheckinGeo({ academia: ACADEMIA, ponto: ponto(caso) })).toEqual({
        ok: false,
        motivo: "coordenadas_invalidas",
      });
    }
  });

  it("coordenadas_da_academia_invalidas_tambem_recusam", () => {
    expect(avaliarCheckinGeo({ academia: { ...ACADEMIA, latitude: 123 }, ponto: ponto() })).toEqual(
      { ok: false, motivo: "sem_configuracao" },
    );
  });

  it("limites_validos_de_latitude_e_longitude_nao_sao_invalidos", () => {
    const polo = { latitude: 90, longitude: 180, raioM: 150 };
    expect(
      avaliarCheckinGeo({ academia: polo, ponto: { latitude: 90, longitude: -180, precisaoM: 5 } })
        .ok,
    ).toBe(true);
  });

  it("coordenada_invalida_tem_prioridade_sobre_precisao_ruim", () => {
    expect(
      avaliarCheckinGeo({ academia: ACADEMIA, ponto: ponto({ latitude: 200, precisaoM: 500 }) }),
    ).toEqual({ ok: false, motivo: "coordenadas_invalidas" });
  });
});
