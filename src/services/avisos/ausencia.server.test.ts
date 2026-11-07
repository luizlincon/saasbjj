import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fakeSupabase, type Chamada, type RespostaTabela } from "@/test/fake-supabase";

const mocks = vi.hoisted(() => ({ enfileirar: vi.fn() }));
vi.mock("./enfileirar.server", () => ({ enfileirarAvisoAoAluno: mocks.enfileirar }));

import { gerarAvisosAusencia } from "./ausencia.server";

const AGORA = new Date("2026-11-03T11:30:00Z"); // terça 08:30 em Brasília; hoje = 2026-11-03

const matricula = (studentId: string, start = "2025-03-01", status = "ativo") => ({
  student_id: studentId,
  start_date: start,
  students: { id: studentId, status },
});

interface Cenario {
  matriculas?: unknown[] | RespostaTabela;
  suspensoes?: unknown[];
  /** Quem treinou nos últimos 7 dias; função = uma lista por página pedida (1, 2, ...). */
  recentes?: string[] | ((pagina: number) => string[]);
  /** Data da última presença dos candidatos ausentes (a mesma para todos no fake); `null` = nunca veio. */
  ultima?: string | null;
}

function montar(c: Cenario = {}) {
  let paginasRecentes = 0;
  const f = fakeSupabase({
    enrollments:
      typeof c.matriculas === "function"
        ? c.matriculas
        : { data: c.matriculas ?? [matricula("s1")] },
    suspensions: { data: c.suspensoes ?? [] },
    attendance: (metodos) => {
      if (metodos.includes("eq")) {
        return { data: c.ultima === null ? null : { attended_on: c.ultima ?? "2026-10-20" } };
      }
      paginasRecentes += 1;
      const lista =
        typeof c.recentes === "function"
          ? c.recentes(paginasRecentes)
          : (c.recentes ?? ["alguem-que-treinou"]); // por padrão a academia funcionou na semana
      return { data: lista.map((student_id) => ({ student_id })) };
    },
  });
  return { supabase: f.cliente, chamadas: f.chamadas };
}

const chamadasDe = (chamadas: Chamada[], tabela: string, metodo: string) =>
  chamadas.filter((c) => c.tabela === tabela && c.metodo === metodo);

beforeEach(() => {
  mocks.enfileirar.mockReset();
  mocks.enfileirar.mockResolvedValue({ criados: 2 });
});
afterEach(() => vi.restoreAllMocks());

describe("gerarAvisosAusencia: janela das 08:00 às 09:00", () => {
  it.each([
    ["07:59", "2026-11-03T10:59:00Z"],
    ["09:00", "2026-11-03T12:00:00Z"],
    ["15:00", "2026-11-03T18:00:00Z"],
  ])("as_%s_nao_consulta_nem_avisa", async (_hora, instante) => {
    const { supabase, chamadas } = montar();
    const r = await gerarAvisosAusencia({ supabase, agora: new Date(instante) });
    expect(r).toEqual({ criados: 0 });
    expect(chamadas).toHaveLength(0);
    expect(mocks.enfileirar).not.toHaveBeenCalled();
  });
});

describe("gerarAvisosAusencia: quem é avisado", () => {
  it("ausente_ha_mais_de_7_dias_gera_um_aviso_por_episodio", async () => {
    const { supabase } = montar({ ultima: "2026-10-20" });
    const r = await gerarAvisosAusencia({ supabase, agora: AGORA });
    expect(mocks.enfileirar).toHaveBeenCalledTimes(1);
    expect(mocks.enfileirar).toHaveBeenCalledWith({
      supabase,
      studentId: "s1",
      tipo: "ausencia",
      evento: "s1:2026-10-20",
      variaveis: { dias: "14" },
      agora: AGORA,
    });
    expect(r).toEqual({ criados: 2 });
  });

  it("ultima_presenca_ha_exatamente_7_dias_nao_avisa_e_8_avisa", async () => {
    const sete = montar({ ultima: "2026-10-27" });
    await gerarAvisosAusencia({ supabase: sete.supabase, agora: AGORA });
    expect(mocks.enfileirar).not.toHaveBeenCalled();

    const oito = montar({ ultima: "2026-10-26" });
    await gerarAvisosAusencia({ supabase: oito.supabase, agora: AGORA });
    expect(mocks.enfileirar).toHaveBeenCalledWith(
      expect.objectContaining({ evento: "s1:2026-10-26", variaveis: { dias: "8" } }),
    );
  });

  it("quem_treinou_nos_ultimos_7_dias_nao_e_avisado", async () => {
    const { supabase } = montar({
      matriculas: [matricula("s1"), matricula("s2")],
      recentes: ["s1"],
    });
    await gerarAvisosAusencia({ supabase, agora: AGORA });
    expect(mocks.enfileirar).toHaveBeenCalledTimes(1);
    expect(mocks.enfileirar).toHaveBeenCalledWith(expect.objectContaining({ studentId: "s2" }));
  });

  it("suspensao_em_vigor_isenta_do_aviso", async () => {
    const { supabase } = montar({
      matriculas: [matricula("s1"), matricula("s2")],
      suspensoes: [{ student_id: "s1" }],
    });
    await gerarAvisosAusencia({ supabase, agora: AGORA });
    expect(mocks.enfileirar).toHaveBeenCalledTimes(1);
    expect(mocks.enfileirar).toHaveBeenCalledWith(expect.objectContaining({ studentId: "s2" }));
  });

  it("so_alunos_ativos_ou_inadimplentes_contam", async () => {
    const { supabase } = montar({
      matriculas: [
        matricula("s1", "2025-03-01", "ativo"),
        matricula("s2", "2025-03-01", "inadimplente"),
        matricula("s3", "2025-03-01", "suspenso"),
        matricula("s4", "2025-03-01", "inativo"),
        matricula("s5", "2025-03-01", "cancelado"),
      ],
    });
    await gerarAvisosAusencia({ supabase, agora: AGORA });
    const avisados = mocks.enfileirar.mock.calls.map((c) => c[0].studentId).sort();
    expect(avisados).toEqual(["s1", "s2"]);
  });

  it("sem_nenhuma_presenca_conta_a_partir_do_inicio_da_matricula", async () => {
    const { supabase } = montar({ matriculas: [matricula("s1", "2026-10-14")], ultima: null });
    await gerarAvisosAusencia({ supabase, agora: AGORA });
    expect(mocks.enfileirar).toHaveBeenCalledWith(
      expect.objectContaining({ evento: "s1:2026-10-14", variaveis: { dias: "20" } }),
    );
  });

  it("matricula_recente_sem_presenca_nao_e_ausencia", async () => {
    const { supabase } = montar({ matriculas: [matricula("s1", "2026-10-27")], ultima: null });
    await gerarAvisosAusencia({ supabase, agora: AGORA });
    expect(mocks.enfileirar).not.toHaveBeenCalled();
    const { supabase: s2 } = montar({ matriculas: [matricula("s1", "2026-10-26")], ultima: null });
    await gerarAvisosAusencia({ supabase: s2, agora: AGORA });
    expect(mocks.enfileirar).toHaveBeenCalledTimes(1);
  });

  it("duas_matriculas_ativas_do_mesmo_aluno_geram_um_aviso_so_com_o_inicio_mais_antigo", async () => {
    const { supabase } = montar({
      matriculas: [matricula("s1", "2026-10-20"), matricula("s1", "2026-10-10")],
      ultima: null,
    });
    await gerarAvisosAusencia({ supabase, agora: AGORA });
    expect(mocks.enfileirar).toHaveBeenCalledTimes(1);
    expect(mocks.enfileirar).toHaveBeenCalledWith(
      expect.objectContaining({ evento: "s1:2026-10-10" }),
    );
  });

  it("a_data_de_hoje_e_a_de_brasilia_nao_a_do_utc", async () => {
    // 2026-11-04T11:30Z = 08:30 do dia 04 em Brasília; última presença 2026-10-27 já são 8 dias.
    const { supabase } = montar({ ultima: "2026-10-27" });
    await gerarAvisosAusencia({ supabase, agora: new Date("2026-11-04T11:30:00Z") });
    expect(mocks.enfileirar).toHaveBeenCalledWith(
      expect.objectContaining({ variaveis: { dias: "8" } }),
    );
  });

  it("sem_matriculas_ativas_nao_faz_mais_consultas", async () => {
    const { supabase, chamadas } = montar({ matriculas: [] });
    expect(await gerarAvisosAusencia({ supabase, agora: AGORA })).toEqual({ criados: 0 });
    expect(chamadas.some((c) => c.tabela === "attendance")).toBe(false);
  });
});

describe("gerarAvisosAusencia: filtros e limite de linhas", () => {
  it("filtra_no_banco_por_matricula_ativa_e_status_do_aluno", async () => {
    const { supabase, chamadas } = montar();
    await gerarAvisosAusencia({ supabase, agora: AGORA });
    expect(chamadasDe(chamadas, "enrollments", "eq")[0]?.args).toEqual(["status", "ativa"]);
    expect(chamadasDe(chamadas, "enrollments", "in")[0]?.args).toEqual([
      "students.status",
      ["ativo", "inadimplente"],
    ]);
  });

  it("suspensao_em_vigor_e_start_date_ate_hoje_e_retorno_nulo_ou_futuro", async () => {
    const { supabase, chamadas } = montar();
    await gerarAvisosAusencia({ supabase, agora: AGORA });
    expect(chamadasDe(chamadas, "suspensions", "lte")[0]?.args).toEqual([
      "start_date",
      "2026-11-03",
    ]);
    expect(chamadasDe(chamadas, "suspensions", "or")[0]?.args).toEqual([
      "return_date.is.null,return_date.gte.2026-11-03",
    ]);
  });

  it("presencas_recentes_sao_so_dos_ultimos_7_dias", async () => {
    const { supabase, chamadas } = montar();
    await gerarAvisosAusencia({ supabase, agora: AGORA });
    const gte = chamadasDe(chamadas, "attendance", "gte");
    expect(gte).toHaveLength(1);
    expect(gte[0]?.args).toEqual(["attended_on", "2026-10-27"]);
  });

  it("ultima_presenca_so_e_buscada_para_os_candidatos_ausentes", async () => {
    const { supabase, chamadas } = montar({
      matriculas: [matricula("s1"), matricula("s2"), matricula("s3")],
      recentes: ["s1", "s2"],
    });
    await gerarAvisosAusencia({ supabase, agora: AGORA });
    const porAluno = chamadasDe(chamadas, "attendance", "eq");
    expect(porAluno.map((c) => c.args)).toEqual([["student_id", "s3"]]);
  });

  it("pagina_as_matriculas_alem_de_1000_linhas", async () => {
    let pagina = 0;
    const mil = Array.from({ length: 1000 }, (_, i) => matricula(`a${i}`));
    const { supabase, chamadas } = montar({
      matriculas: (metodos) => {
        if (!metodos.includes("range")) return { data: [] };
        pagina += 1;
        return { data: pagina === 1 ? mil : [matricula("ultimo")] };
      },
      // os 1000 da 1ª página treinaram (presenças também vêm paginadas): só "ultimo" é ausente
      recentes: (pagina) => (pagina === 1 ? mil.map((m) => m.student_id) : []),
    });
    await gerarAvisosAusencia({ supabase, agora: AGORA });
    const ranges = chamadasDe(chamadas, "enrollments", "range").map((c) => c.args);
    expect(ranges).toEqual([
      [0, 999],
      [1000, 1999],
    ]);
    expect(chamadasDe(chamadas, "attendance", "range").map((c) => c.args)).toEqual([
      [0, 999],
      [1000, 1999],
    ]);
    expect(mocks.enfileirar).toHaveBeenCalledTimes(1);
    expect(mocks.enfileirar).toHaveBeenCalledWith(expect.objectContaining({ studentId: "ultimo" }));
  });
});

describe("gerarAvisosAusencia: erros", () => {
  it("erro_de_consulta_propaga", async () => {
    const f = fakeSupabase({
      enrollments: { error: { message: "banco fora" } },
      suspensions: { data: [] },
      attendance: { data: [] },
    });
    await expect(gerarAvisosAusencia({ supabase: f.cliente, agora: AGORA })).rejects.toBeTruthy();
  });

  it("falha_em_um_aluno_nao_impede_os_outros_mas_e_reportada_no_fim", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    mocks.enfileirar.mockImplementation(async ({ studentId }: { studentId: string }) => {
      if (studentId === "s1") throw new Error("modelo quebrado");
      return { criados: 2 };
    });
    const { supabase } = montar({ matriculas: [matricula("s1"), matricula("s2")] });
    await expect(gerarAvisosAusencia({ supabase, agora: AGORA })).rejects.toThrow(/1 de 2/);
    expect(mocks.enfileirar).toHaveBeenCalledTimes(2);
  });
});

describe("gerarAvisosAusencia: teto de dias", () => {
  // Passado do teto a pessoa provavelmente saiu da academia: "sentimos a sua falta, já faz 300 dias" a todo ex-aluno
  // com matrícula ainda ativa no sistema seria spam. Isso é assunto da administração, não de aviso automático.
  it("ausente_ha_60_dias_ainda_e_avisado", async () => {
    const { supabase } = montar({ ultima: "2026-09-04" }); // hoje 2026-11-03: 60 dias
    await gerarAvisosAusencia({ supabase, agora: AGORA });
    expect(mocks.enfileirar).toHaveBeenCalledWith(
      expect.objectContaining({ evento: "s1:2026-09-04", variaveis: { dias: "60" } }),
    );
  });

  it("ausente_ha_61_dias_nao_e_avisado", async () => {
    const { supabase } = montar({ ultima: "2026-09-03" });
    const r = await gerarAvisosAusencia({ supabase, agora: AGORA });
    expect(mocks.enfileirar).not.toHaveBeenCalled();
    expect(r).toEqual({ criados: 0 });
  });

  it("matricula_antiga_sem_nenhuma_presenca_nao_e_avisada", async () => {
    const { supabase } = montar({ ultima: null, matriculas: [matricula("s1", "2025-03-01")] });
    await gerarAvisosAusencia({ supabase, agora: AGORA });
    expect(mocks.enfileirar).not.toHaveBeenCalled();
  });
});

describe("gerarAvisosAusencia: recesso e lançamento (revisão I4)", () => {
  // Recesso de fim de ano, feriado prolongado ou biometria fora do ar: ninguém treinou, e "já faz 8 dias" para todos
  // os alunos seria um aviso falso. Sem nenhuma presença na semana, não avisa ninguém.
  it("academia_sem_nenhuma_presenca_nos_ultimos_7_dias_nao_avisa_ninguem", async () => {
    const { supabase, chamadas } = montar({
      matriculas: [matricula("s1"), matricula("s2")],
      recentes: [],
    });
    const r = await gerarAvisosAusencia({ supabase, agora: AGORA });
    expect(r).toEqual({ criados: 0 });
    expect(mocks.enfileirar).not.toHaveBeenCalled();
    // nem consulta a última presença de ninguém
    expect(chamadasDe(chamadas, "attendance", "eq")).toHaveLength(0);
  });

  // Lançamento: todo aluno ausente de 8 a 60 dias seria avisado de uma vez. Cada execução cria no máximo 10 avisos
  // novos (a janela tem 4 execuções: até 40 por dia); o resto continua nos dias seguintes, pela chave de episódio.
  it("cada_execucao_cria_no_maximo_10_avisos_novos", async () => {
    const alunos = Array.from({ length: 25 }, (_, i) => matricula(`s${i}`));
    const { supabase } = montar({ matriculas: alunos });
    await gerarAvisosAusencia({ supabase, agora: AGORA });
    expect(mocks.enfileirar).toHaveBeenCalledTimes(10);
  });

  it("quem_ja_tinha_aviso_nao_gasta_o_limite_da_execucao", async () => {
    // os 10 primeiros já foram avisados (criados: 0); os seguintes entram no limite
    const alunos = Array.from({ length: 25 }, (_, i) => matricula(`s${i}`));
    const { supabase } = montar({ matriculas: alunos });
    let chamada = 0;
    mocks.enfileirar.mockImplementation(async () => ({ criados: ++chamada <= 10 ? 0 : 2 }));
    const r = await gerarAvisosAusencia({ supabase, agora: AGORA });
    expect(mocks.enfileirar).toHaveBeenCalledTimes(20); // 10 já avisados + 10 novos
    expect(r).toEqual({ criados: 20 });
  });
});
