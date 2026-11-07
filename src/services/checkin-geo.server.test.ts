import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fakeSupabase, gravou } from "@/test/fake-supabase";

const mocks = vi.hoisted(() => ({ registrar: vi.fn(), avisar: vi.fn() }));
vi.mock("./facial-attendance.server", () => ({ registrarPresencaFacial: mocks.registrar }));
vi.mock("./avisos/avisar-professores.server", () => ({
  avisarProfessoresPendencia: mocks.avisar,
}));

import { registrarCheckinGeo } from "./checkin-geo.server";

const AGORA = new Date("2026-11-03T22:30:00Z");
const ACADEMIA = { latitude: -23.55052, longitude: -46.633308, geo_radius_m: 150 };
const PERTO = { latitude: -23.55052, longitude: -46.633308, precisaoM: 15 };

const montar = (academy: unknown = ACADEMIA) => {
  const f = fakeSupabase({ academy_settings: { data: academy } });
  return { supabase: f.cliente, chamadas: f.chamadas };
};

const resultado = (status: string) => ({
  status,
  primeiroNome: "Ana",
  turma: "Adulto 19h",
  turmaId: "c1",
});

beforeEach(() => {
  mocks.registrar.mockReset();
  mocks.avisar.mockReset();
  mocks.avisar.mockResolvedValue({ criados: 1 });
});
afterEach(() => vi.restoreAllMocks());

describe("registrarCheckinGeo: recusas do GPS não registram presença", () => {
  it("sem_coordenadas_da_academia", async () => {
    const { supabase } = montar({ latitude: null, longitude: null, geo_radius_m: 150 });
    const r = await registrarCheckinGeo({ supabase, studentId: "s1", ponto: PERTO, now: AGORA });
    expect(r).toEqual({ aceito: false, motivo: "sem_configuracao" });
    expect(mocks.registrar).not.toHaveBeenCalled();
  });

  it("sem_linha_de_configuracao", async () => {
    const { supabase } = montar(null);
    const r = await registrarCheckinGeo({ supabase, studentId: "s1", ponto: PERTO, now: AGORA });
    expect(r).toEqual({ aceito: false, motivo: "sem_configuracao" });
    expect(mocks.registrar).not.toHaveBeenCalled();
  });

  it("fora_do_raio", async () => {
    const { supabase } = montar();
    const longe = { latitude: -23.56, longitude: -46.633308, precisaoM: 10 };
    const r = await registrarCheckinGeo({ supabase, studentId: "s1", ponto: longe, now: AGORA });
    expect(r).toEqual({ aceito: false, motivo: "fora_do_raio" });
    expect(mocks.registrar).not.toHaveBeenCalled();
  });

  it("precisao_ruim", async () => {
    const { supabase } = montar();
    const r = await registrarCheckinGeo({
      supabase,
      studentId: "s1",
      ponto: { ...PERTO, precisaoM: 250 },
      now: AGORA,
    });
    expect(r).toEqual({ aceito: false, motivo: "precisao_ruim" });
    expect(mocks.registrar).not.toHaveBeenCalled();
  });

  it("coordenadas_invalidas", async () => {
    const { supabase } = montar();
    const r = await registrarCheckinGeo({
      supabase,
      studentId: "s1",
      ponto: { ...PERTO, latitude: 400 },
      now: AGORA,
    });
    expect(r).toEqual({ aceito: false, motivo: "coordenadas_invalidas" });
  });

  it("erro_ao_ler_a_configuracao_propaga", async () => {
    const f = fakeSupabase({ academy_settings: { error: { message: "banco fora" } } });
    await expect(
      registrarCheckinGeo({ supabase: f.cliente, studentId: "s1", ponto: PERTO, now: AGORA }),
    ).rejects.toBeTruthy();
  });
});

describe("registrarCheckinGeo: aceito", () => {
  it("le_a_configuracao_da_academia", async () => {
    const { supabase, chamadas } = montar();
    mocks.registrar.mockResolvedValue(resultado("PRESENCA_REGISTRADA"));
    await registrarCheckinGeo({ supabase, studentId: "s1", ponto: PERTO, now: AGORA });
    const [sel] = gravou(chamadas, "academy_settings", "select");
    expect(String(sel?.args[0])).toMatch(/latitude.*longitude.*geo_radius_m/);
  });

  it("chama_a_regra_unica_com_origem_geo_e_devolve_status_e_turma", async () => {
    const { supabase } = montar();
    mocks.registrar.mockResolvedValue(resultado("PRESENCA_REGISTRADA"));
    const r = await registrarCheckinGeo({ supabase, studentId: "s1", ponto: PERTO, now: AGORA });
    expect(mocks.registrar).toHaveBeenCalledWith({ studentId: "s1", origem: "geo", now: AGORA });
    expect(r).toEqual({ aceito: true, status: "PRESENCA_REGISTRADA", turma: "Adulto 19h" });
    expect(mocks.avisar).not.toHaveBeenCalled();
  });

  it("raio_e_numerico_mesmo_se_o_banco_devolver_texto", async () => {
    const { supabase } = montar({
      latitude: "-23.550520",
      longitude: "-46.633308",
      geo_radius_m: 150,
    });
    mocks.registrar.mockResolvedValue(resultado("PRESENCA_REGISTRADA"));
    const r = await registrarCheckinGeo({ supabase, studentId: "s1", ponto: PERTO, now: AGORA });
    expect(r).toMatchObject({ aceito: true });
  });

  it.each(["ALREADY_PRESENT", "FORA_DO_HORARIO", "ACESSO_BLOQUEADO", "WEEKLY_LIMIT_REACHED"])(
    "status_%s_passa_adiante_sem_aviso_aos_professores",
    async (status) => {
      const { supabase } = montar();
      mocks.registrar.mockResolvedValue(resultado(status));
      const r = await registrarCheckinGeo({ supabase, studentId: "s1", ponto: PERTO, now: AGORA });
      expect(r).toMatchObject({ aceito: true, status });
      expect(mocks.avisar).not.toHaveBeenCalled();
    },
  );
});

describe("registrarCheckinGeo: aluno em atraso", () => {
  it("avisa_os_professores_da_turma", async () => {
    const { supabase } = montar();
    mocks.registrar.mockResolvedValue(resultado("PRESENCA_COM_PENDENCIA"));
    const r = await registrarCheckinGeo({ supabase, studentId: "s1", ponto: PERTO, now: AGORA });
    expect(r).toEqual({ aceito: true, status: "PRESENCA_COM_PENDENCIA", turma: "Adulto 19h" });
    expect(mocks.avisar).toHaveBeenCalledWith({
      supabase,
      studentId: "s1",
      turmaId: "c1",
      agora: AGORA,
    });
  });

  it("falha_do_aviso_e_logada_e_nunca_derruba_o_check_in", async () => {
    const erro = vi.spyOn(console, "error").mockImplementation(() => {});
    const { supabase } = montar();
    mocks.registrar.mockResolvedValue(resultado("PRESENCA_COM_PENDENCIA"));
    mocks.avisar.mockRejectedValue(new Error("fila fora"));
    const r = await registrarCheckinGeo({ supabase, studentId: "s1", ponto: PERTO, now: AGORA });
    expect(r).toMatchObject({ aceito: true, status: "PRESENCA_COM_PENDENCIA" });
    expect(erro).toHaveBeenCalled();
  });
});
