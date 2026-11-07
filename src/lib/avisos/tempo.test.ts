import { describe, expect, it } from "vitest";
import { calcularExpiracao, dentroDaJanela, proximaAbertura } from "./tempo";

const d = (iso: string) => new Date(iso);

describe("dentroDaJanela (08:00-20:00 em Brasilia)", () => {
  it.each([
    ["2026-11-03T11:00:00Z", true], // 08:00 BRT
    ["2026-11-03T10:59:00Z", false], // 07:59 BRT
    ["2026-11-03T22:59:00Z", true], // 19:59 BRT
    ["2026-11-03T23:00:00Z", false], // 20:00 BRT
    ["2026-11-04T02:50:00Z", false], // 23:50 BRT do dia anterior
  ])("%s -> %s", (iso, esperado) => {
    expect(dentroDaJanela(d(iso))).toBe(esperado);
  });
});

describe("proximaAbertura", () => {
  it("depois_das_20h_vai_para_as_8h_do_dia_seguinte", () => {
    expect(proximaAbertura(d("2026-11-03T23:30:00Z")).toISOString()).toBe(
      "2026-11-04T11:00:00.000Z",
    );
  });

  it("de_madrugada_vai_para_as_8h_do_mesmo_dia", () => {
    expect(proximaAbertura(d("2026-11-03T08:00:00Z")).toISOString()).toBe(
      "2026-11-03T11:00:00.000Z",
    );
  });

  it("virada_do_dia_em_utc_usa_o_calendario_de_brasilia", () => {
    // 02:50Z de 04/11 = 23:50 BRT de 03/11 -> abre 08:00 BRT de 04/11
    expect(proximaAbertura(d("2026-11-04T02:50:00Z")).toISOString()).toBe(
      "2026-11-04T11:00:00.000Z",
    );
  });

  it("dentro_da_janela_devolve_o_mesmo_instante", () => {
    const agora = d("2026-11-03T15:00:00Z");
    expect(proximaAbertura(agora).getTime()).toBe(agora.getTime());
  });
});

describe("calcularExpiracao", () => {
  it("atraso_expira_24h_depois", () => {
    const t = d("2026-11-03T14:00:00Z");
    expect(calcularExpiracao("atraso", t).getTime()).toBe(t.getTime() + 24 * 3600 * 1000);
  });

  it("aviso_ao_professor_expira_24h_depois", () => {
    const t = d("2026-11-03T14:00:00Z");
    expect(calcularExpiracao("aviso_professor_atraso", t).getTime()).toBe(
      t.getTime() + 24 * 3600 * 1000,
    );
  });

  it.each(["matricula_confirmada", "cobranca_avulsa", "graduacao", "ausencia"] as const)(
    "%s_nao_depende_de_data_e_expira_24h_depois",
    (tipo) => {
      const t = d("2026-11-03T14:00:00Z");
      expect(calcularExpiracao(tipo, t).getTime()).toBe(t.getTime() + 24 * 3600 * 1000);
    },
  );

  it.each(["lembrete_vespera", "vencimento"] as const)(
    "%s_expira_na_meia_noite_de_brasilia_seguinte_mais_24h",
    (tipo) => {
      expect(calcularExpiracao(tipo, d("2026-11-03T14:00:00Z")).toISOString()).toBe(
        "2026-11-05T03:00:00.000Z",
      );
    },
  );
});
