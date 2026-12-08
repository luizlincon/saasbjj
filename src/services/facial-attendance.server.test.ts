import { beforeEach, describe, expect, it, vi } from "vitest";
import { fakeSupabase, gravou, type Chamada } from "@/test/fake-supabase";

const mocks = vi.hoisted(() => ({ supabase: null as unknown, saude: vi.fn() }));
vi.mock("@/integrations/supabase/client.server", () => ({
  get supabaseAdmin() {
    return mocks.supabase;
  },
}));
vi.mock("@/services/financial-motor.server", () => ({ getStudentFinancialHealth: mocks.saude }));

import { registrarPresencaFacial } from "./facial-attendance.server";

const AGORA = new Date("2026-11-03T22:30:00Z"); // terça, 19:30 em Brasília
const ENTRADA = { studentId: "s1", similarity: 0.7, terminalId: "terminal-01", now: AGORA };

const saude = (sobre: Record<string, unknown> = {}) => ({
  is_regular: true,
  can_access: true,
  can_use_biometrics: true,
  status_summary: "regular",
  total_overdue: 0,
  next_due_date: null,
  active_enrollment_id: "e1",
  overdue_charges_count: 0,
  ...sobre,
});
const EM_ATRASO = {
  is_regular: false,
  can_access: false,
  status_summary: "late",
  total_overdue: 100,
  overdue_charges_count: 1,
};

interface Cenario {
  turmas?: unknown[];
  attendance?: { data?: unknown; error?: unknown };
}

/** Aluno com biometria e consentimento, plano ilimitado e uma turma agora. Devolve as chamadas gravadas. */
function montar(c: Cenario = {}): Chamada[] {
  const f = fakeSupabase({
    students: {
      data: {
        id: "s1",
        full_name: "Ana Souza",
        status: "ativo",
        facial_profiles: [{ active: true }],
      },
    },
    facial_consents: { data: { consent_given: true } },
    classes: {
      data: c.turmas ?? [{ id: "c1", name: "Adulto 19h", start_time: "19:00", end_time: "20:00" }],
    },
    enrollments: { data: { plan: { weekly_frequency: 3, unlimited: true } } },
    attendance: c.attendance ?? { data: null },
    facial_events: {},
  });
  mocks.supabase = f.cliente;
  return f.chamadas;
}

beforeEach(() => {
  mocks.saude.mockReset();
});

describe("registrarPresencaFacial: aluno em atraso", () => {
  it("registra_a_presenca_e_devolve_PRESENCA_COM_PENDENCIA_com_a_turma", async () => {
    mocks.saude.mockResolvedValue(saude(EM_ATRASO));
    const chamadas = montar();
    const r = await registrarPresencaFacial(ENTRADA);
    expect(r).toEqual({
      status: "PRESENCA_COM_PENDENCIA",
      primeiroNome: "Ana",
      turma: "Adulto 19h",
      turmaId: "c1",
    });
    expect(gravou(chamadas, "attendance", "insert")).toHaveLength(1);
  });

  it("aluno_regular_continua_PRESENCA_REGISTRADA", async () => {
    mocks.saude.mockResolvedValue(saude());
    const chamadas = montar();
    const r = await registrarPresencaFacial(ENTRADA);
    expect(r).toMatchObject({ status: "PRESENCA_REGISTRADA", turmaId: "c1" });
    expect(gravou(chamadas, "attendance", "insert")).toHaveLength(1);
  });

  it("presenca_ja_registrada_no_dia_nao_e_pendencia_de_novo", async () => {
    mocks.saude.mockResolvedValue(saude(EM_ATRASO));
    const chamadas = montar({ attendance: { data: { id: "x" } } });
    const r = await registrarPresencaFacial(ENTRADA);
    expect(r.status).toBe("ALREADY_PRESENT");
    expect(gravou(chamadas, "attendance", "insert")).toHaveLength(0);
  });

  it("gravacao_simultanea_unique_violation_tambem_e_ALREADY_PRESENT", async () => {
    mocks.saude.mockResolvedValue(saude(EM_ATRASO));
    montar({ attendance: { error: { code: "23505" } } });
    expect((await registrarPresencaFacial(ENTRADA)).status).toBe("ALREADY_PRESENT");
  });
});

describe("registrarPresencaFacial: turmaId nos demais caminhos", () => {
  it("acesso_bloqueado_nao_tem_turma_nem_grava_presenca", async () => {
    mocks.saude.mockResolvedValue(saude({ can_use_biometrics: false }));
    const chamadas = montar();
    const r = await registrarPresencaFacial(ENTRADA);
    expect(r).toEqual({
      status: "ACESSO_BLOQUEADO",
      primeiroNome: "Ana",
      turma: null,
      turmaId: null,
    });
    expect(gravou(chamadas, "attendance", "insert")).toHaveLength(0);
  });

  it("fora_do_horario_nao_tem_turma", async () => {
    mocks.saude.mockResolvedValue(saude(EM_ATRASO));
    montar({ turmas: [] });
    const r = await registrarPresencaFacial(ENTRADA);
    expect(r).toMatchObject({ status: "FORA_DO_HORARIO", turma: null, turmaId: null });
  });
});

describe("registrarPresencaFacial: perfil facial e status do aluno", () => {
  /** Como o banco de produção devolve `facial_profiles` (um objeto, pois `student_id` é único). */
  function montarComPerfil(perfil: unknown, status = "ativo"): Chamada[] {
    const f = fakeSupabase({
      students: { data: { id: "s1", full_name: "Ana Souza", status, facial_profiles: perfil } },
      facial_consents: { data: { consent_given: true } },
      classes: { data: [{ id: "c1", name: "Adulto 19h", start_time: "19:00", end_time: "20:00" }] },
      enrollments: { data: { plan: { weekly_frequency: 3, unlimited: true } } },
      attendance: { data: null },
      facial_events: {},
    });
    mocks.supabase = f.cliente;
    return f.chamadas;
  }

  it("perfil_como_objeto_unico_registra_a_presenca (formato real do banco)", async () => {
    mocks.saude.mockResolvedValue(saude());
    const chamadas = montarComPerfil({ active: true });
    expect((await registrarPresencaFacial(ENTRADA)).status).toBe("PRESENCA_REGISTRADA");
    expect(gravou(chamadas, "attendance", "insert")).toHaveLength(1);
  });

  it("perfil_inativo_ou_ausente_continua_PERFIL_INVALIDO", async () => {
    mocks.saude.mockResolvedValue(saude());
    montarComPerfil({ active: false });
    expect((await registrarPresencaFacial(ENTRADA)).status).toBe("PERFIL_INVALIDO");
    montarComPerfil(null);
    expect((await registrarPresencaFacial(ENTRADA)).status).toBe("PERFIL_INVALIDO");
  });

  it.each(["cancelado", "inativo", "suspenso"])("aluno_%s_nao_marca_presenca", async (status) => {
    mocks.saude.mockResolvedValue(saude());
    const chamadas = montarComPerfil({ active: true }, status);
    const r = await registrarPresencaFacial(ENTRADA);
    expect(r).toMatchObject({ status: "ACESSO_BLOQUEADO", primeiroNome: "Ana" });
    expect(gravou(chamadas, "attendance", "insert")).toHaveLength(0);
  });

  it("aluno_inadimplente_ainda_marca_presenca_com_pendencia", async () => {
    mocks.saude.mockResolvedValue(saude(EM_ATRASO));
    const chamadas = montarComPerfil({ active: true }, "inadimplente");
    expect((await registrarPresencaFacial(ENTRADA)).status).toBe("PRESENCA_COM_PENDENCIA");
    expect(gravou(chamadas, "attendance", "insert")).toHaveLength(1);
  });
});

describe("registrarPresencaFacial: origem facial (padrão)", () => {
  it("grava_source_facial_e_o_evento_facial", async () => {
    mocks.saude.mockResolvedValue(saude());
    const chamadas = montar();
    await registrarPresencaFacial(ENTRADA);
    const [insercao] = gravou(chamadas, "attendance", "insert");
    expect(insercao?.args[0]).toMatchObject({ source: "facial" });
    expect(gravou(chamadas, "facial_events", "insert")).toHaveLength(1);
  });
});

describe("registrarPresencaFacial: origem geo", () => {
  const GEO = { studentId: "s1", origem: "geo" as const, now: AGORA };

  /** Aluno SEM perfil facial e SEM consentimento: para geo, nada disso importa. */
  function montarGeo(c: Cenario & { matricula?: unknown } = {}): Chamada[] {
    const f = fakeSupabase({
      students: {
        data: { id: "s1", full_name: "Ana Souza", status: "ativo", facial_profiles: [] },
      },
      facial_consents: { data: null },
      classes: {
        data: c.turmas ?? [{ id: "c1", name: "Adulto 19h", start_time: "19:00", end_time: "20:00" }],
      },
      enrollments: { data: c.matricula ?? { plan: { weekly_frequency: 3, unlimited: true } } },
      attendance: c.attendance ?? { data: null },
      facial_events: {},
    });
    mocks.supabase = f.cliente;
    return f.chamadas;
  }

  it("nao_exige_perfil_facial_nem_consentimento_e_grava_source_geo", async () => {
    mocks.saude.mockResolvedValue(saude());
    const chamadas = montarGeo();
    const r = await registrarPresencaFacial(GEO);
    expect(r).toMatchObject({ status: "PRESENCA_REGISTRADA", turma: "Adulto 19h", turmaId: "c1" });
    const [insercao] = gravou(chamadas, "attendance", "insert");
    expect(insercao?.args[0]).toMatchObject({ source: "geo", student_id: "s1", class_id: "c1" });
    expect(gravou(chamadas, "facial_consents", "select")).toHaveLength(0);
  });

  it("nunca_grava_facial_events", async () => {
    mocks.saude.mockResolvedValue(saude());
    const chamadas = montarGeo();
    await registrarPresencaFacial(GEO);
    expect(gravou(chamadas, "facial_events", "insert")).toHaveLength(0);
  });

  it("fora_do_horario_tambem_nao_grava_facial_events", async () => {
    mocks.saude.mockResolvedValue(saude());
    const chamadas = montarGeo({ turmas: [] });
    const r = await registrarPresencaFacial(GEO);
    expect(r.status).toBe("FORA_DO_HORARIO");
    expect(gravou(chamadas, "facial_events", "insert")).toHaveLength(0);
    expect(gravou(chamadas, "attendance", "insert")).toHaveLength(0);
  });

  it("acesso_bloqueado_continua_valendo", async () => {
    mocks.saude.mockResolvedValue(saude({ can_use_biometrics: false }));
    const chamadas = montarGeo();
    expect((await registrarPresencaFacial(GEO)).status).toBe("ACESSO_BLOQUEADO");
    expect(gravou(chamadas, "attendance", "insert")).toHaveLength(0);
  });

  it("aluno_em_atraso_registra_com_pendencia", async () => {
    mocks.saude.mockResolvedValue(saude(EM_ATRASO));
    const chamadas = montarGeo();
    const r = await registrarPresencaFacial(GEO);
    expect(r.status).toBe("PRESENCA_COM_PENDENCIA");
    expect(gravou(chamadas, "attendance", "insert")).toHaveLength(1);
  });

  it("duplicidade_no_dia_continua_valendo", async () => {
    mocks.saude.mockResolvedValue(saude());
    const chamadas = montarGeo({ attendance: { data: { id: "x" } } });
    expect((await registrarPresencaFacial(GEO)).status).toBe("ALREADY_PRESENT");
    expect(gravou(chamadas, "attendance", "insert")).toHaveLength(0);
  });

  it("limite_semanal_continua_valendo", async () => {
    mocks.saude.mockResolvedValue(saude());
    const chamadas = montarGeo({
      matricula: { plan: { weekly_frequency: 2, unlimited: false } },
      attendance: (metodos: string[]) =>
        metodos.includes("maybeSingle")
          ? { data: null }
          : { data: [{ attended_on: "2026-11-02" }, { attended_on: "2026-11-01" }] },
    } as never);
    expect((await registrarPresencaFacial(GEO)).status).toBe("WEEKLY_LIMIT_REACHED");
    expect(gravou(chamadas, "attendance", "insert")).toHaveLength(0);
  });

  it("aluno_inexistente_continua_ALUNO_NAO_ENCONTRADO", async () => {
    mocks.saude.mockResolvedValue(saude());
    const f = fakeSupabase({ students: { error: { message: "nao achou" } } });
    mocks.supabase = f.cliente;
    expect((await registrarPresencaFacial(GEO)).status).toBe("ALUNO_NAO_ENCONTRADO");
  });

  it("similarity_e_opcional_so_para_geo_o_tipo_aceita_sem_ela", async () => {
    mocks.saude.mockResolvedValue(saude());
    montarGeo();
    // compila sem `similarity` (verificado pelo tsc) e roda sem quebrar
    await expect(registrarPresencaFacial({ studentId: "s1", origem: "geo" })).resolves.toBeDefined();
  });
});

describe("registrarPresencaFacial: regras de turma, status e limite", () => {
  const TURMA = { id: "c1", name: "Adulto 19h", start_time: "19:00", end_time: "20:00" };

  interface Opcoes {
    status?: string;
    turmas?: unknown[];
    vinculos?: unknown[];
    plano?: unknown;
    semana?: unknown[];
    nascimento?: string | null;
  }
  function cenario(o: Opcoes = {}): Chamada[] {
    const f = fakeSupabase({
      students: {
        data: { id: "s1", full_name: "Ana Souza", status: o.status ?? "ativo", birth_date: o.nascimento ?? null, facial_profiles: [{ active: true }] },
      },
      facial_consents: { data: { consent_given: true } },
      classes: { data: o.turmas ?? [TURMA] },
      class_enrollments: { data: o.vinculos ?? [] },
      enrollments: { data: { plan: o.plano ?? { weekly_frequency: 3, unlimited: true } } },
      attendance: (metodos: string[]) =>
        metodos.includes("maybeSingle") ? { data: null } : { data: o.semana ?? [] },
      facial_events: {},
    });
    mocks.supabase = f.cliente;
    return f.chamadas;
  }
  const emBrt = (hhmm: string) => new Date(`2026-11-03T${hhmm}:00-03:00`); // terça

  beforeEach(() => mocks.saude.mockResolvedValue(saude()));

  it.each([
    ["30 min antes do início (18:30) está dentro", "18:30", "PRESENCA_REGISTRADA"],
    ["29 min antes (18:29) está fora", "18:29", "FORA_DO_HORARIO"],
    ["fim exato (20:00) está dentro", "20:00", "PRESENCA_REGISTRADA"],
    ["1 min depois do fim (20:01) está fora", "20:01", "FORA_DO_HORARIO"],
  ])("janela: %s", async (_n, hora, esperado) => {
    cenario();
    expect((await registrarPresencaFacial({ ...ENTRADA, now: emBrt(hora) })).status).toBe(esperado);
  });

  it("turma_unica_com_vinculados_recusa_aluno_nao_matriculado", async () => {
    const chamadas = cenario({ vinculos: [{ class_id: "c1", student_id: "outro" }] });
    const r = await registrarPresencaFacial(ENTRADA);
    expect(r.status).toBe("NAO_MATRICULADO_NA_TURMA");
    expect(gravou(chamadas, "attendance", "insert")).toHaveLength(0);
  });

  it("turma_unica_com_o_aluno_vinculado_registra", async () => {
    cenario({ vinculos: [{ class_id: "c1", student_id: "outro" }, { class_id: "c1", student_id: "s1" }] });
    expect((await registrarPresencaFacial(ENTRADA)).status).toBe("PRESENCA_REGISTRADA");
  });

  it("turma_aberta_sem_ninguem_vinculado_continua_aceitando_qualquer_aluno", async () => {
    cenario({ vinculos: [] });
    expect((await registrarPresencaFacial(ENTRADA)).status).toBe("PRESENCA_REGISTRADA");
  });

  it("duas_turmas_no_mesmo_horario_e_sem_como_decidir_e_AMBIGUOUS_CLASS", async () => {
    const gemea = { id: "c0", name: "Adulto 19h B", start_time: "19:00", end_time: "20:00" };
    cenario({ turmas: [gemea, TURMA], vinculos: [] });
    expect((await registrarPresencaFacial(ENTRADA)).status).toBe("AMBIGUOUS_CLASS");
  });

  it("duas_turmas_sobrepostas_sem_vinculo_decide_pelo_horario_e_nao_manda_a_recepcao", async () => {
    const kids = { id: "c0", name: "Kids", start_time: "18:30", end_time: "19:30" };
    cenario({ turmas: [kids, TURMA], vinculos: [] }); // 19:30: o adulto das 19h está mais perto que o Kids das 18h30
    expect(await registrarPresencaFacial(ENTRADA)).toMatchObject({ status: "PRESENCA_REGISTRADA", turmaId: "c1" });
  });

  it("duas_turmas_decide_pelo_publico_adulto_x_kids", async () => {
    const kids = { id: "c0", name: "Kids", age_group: "kids", start_time: "19:30", end_time: "20:30" };
    const adulto = { id: "c1", name: "Adulto", age_group: "adult", start_time: "19:30", end_time: "21:00" };
    cenario({ turmas: [kids, adulto], vinculos: [], nascimento: "1990-05-05" });
    expect(await registrarPresencaFacial(ENTRADA)).toMatchObject({ status: "PRESENCA_REGISTRADA", turmaId: "c1" });
    cenario({ turmas: [kids, adulto], vinculos: [], nascimento: "2018-05-05" });
    expect(await registrarPresencaFacial(ENTRADA)).toMatchObject({ status: "PRESENCA_REGISTRADA", turmaId: "c0" });
  });

  it("duas_turmas_e_aluno_vinculado_a_uma_fica_com_ela", async () => {
    const kids = { id: "c0", name: "Kids", start_time: "18:30", end_time: "19:30" };
    cenario({ turmas: [kids, TURMA], vinculos: [{ class_id: "c0", student_id: "s1" }] });
    expect(await registrarPresencaFacial(ENTRADA)).toMatchObject({ status: "PRESENCA_REGISTRADA", turmaId: "c0" });
  });

  it("weekly_frequency_nulo_em_plano_nao_ilimitado_nao_bloqueia", async () => {
    cenario({ plano: { weekly_frequency: null, unlimited: false }, semana: [{ attended_on: "2026-11-02" }] });
    expect((await registrarPresencaFacial(ENTRADA)).status).toBe("PRESENCA_REGISTRADA");
  });

  it("weekly_frequency_zero_tambem_nao_bloqueia", async () => {
    cenario({ plano: { weekly_frequency: 0, unlimited: false }, semana: [{ attended_on: "2026-11-02" }] });
    expect((await registrarPresencaFacial(ENTRADA)).status).toBe("PRESENCA_REGISTRADA");
  });

  it("limite_numerico_continua_valendo", async () => {
    cenario({
      plano: { weekly_frequency: 1, unlimited: false },
      semana: [{ attended_on: "2026-11-02" }],
    });
    expect((await registrarPresencaFacial(ENTRADA)).status).toBe("WEEKLY_LIMIT_REACHED");
  });

  it.each(["inativo", "suspenso", "cancelado"])("aluno_%s_nao_marca_presenca", async (status) => {
    const chamadas = cenario({ status });
    expect((await registrarPresencaFacial(ENTRADA)).status).toBe("ACESSO_BLOQUEADO");
    expect(gravou(chamadas, "attendance", "insert")).toHaveLength(0);
  });

  it("aluno_inadimplente_marca_presenca", async () => {
    cenario({ status: "inadimplente" });
    expect((await registrarPresencaFacial(ENTRADA)).status).toBe("PRESENCA_REGISTRADA");
  });

  it("a_checagem_financeira_usa_o_instante_da_presenca", async () => {
    cenario();
    await registrarPresencaFacial(ENTRADA);
    expect(mocks.saude).toHaveBeenCalledWith("s1", AGORA);
  });
});
