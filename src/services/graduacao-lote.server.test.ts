import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fakeSupabase, gravou, type RespostaTabela } from "@/test/fake-supabase";

const enfileirar = vi.fn();
vi.mock("./avisos/enfileirar.server", () => ({
  enfileirarAvisoAoAluno: (...a: unknown[]) => enfileirar(...a),
}));

import { graduarEmLote, podeGraduar } from "./graduacao-lote.server";

const AGORA = new Date("2026-11-03T15:00:00Z"); // 12:00 BRT, dia 03/11

const aluno = (id: string, nome: string, belt: string, degree: number) => ({
  id,
  full_name: nome,
  belt,
  degree,
});

function montar(
  alunos: unknown[],
  extra: { atualizar?: RespostaTabela; graduacoes?: RespostaTabela } = {},
) {
  let n = 0;
  const f = fakeSupabase({
    students: (metodos) =>
      metodos.includes("update")
        ? ((extra.atualizar as { data?: unknown }) ?? {})
        : { data: alunos },
    graduations:
      extra.graduacoes ??
      ((metodos) => (metodos.includes("insert") ? { data: { id: `g${++n}` } } : {})),
  });
  const rodar = (
    linhas: Array<{ studentId: string; belt: string; degree: number }>,
    opcoes: { permitirRetrocesso?: boolean; awardedBy?: string | null; dataISO?: string } = {},
  ) =>
    graduarEmLote({
      supabase: f.cliente,
      linhas: linhas as never,
      dataISO: opcoes.dataISO ?? "2026-11-03",
      awardedBy: opcoes.awardedBy === undefined ? "u-prof" : opcoes.awardedBy,
      permitirRetrocesso: opcoes.permitirRetrocesso ?? false,
      agora: AGORA,
    });
  return { ...f, rodar };
}

beforeEach(() => enfileirar.mockReset().mockResolvedValue({ criados: 2 }));
afterEach(() => vi.restoreAllMocks());

describe("graduarEmLote", () => {
  it("graduacao_valida_insere_em_graduations_atualiza_o_aluno_e_avisa", async () => {
    const { rodar, chamadas, cliente } = montar([aluno("luis", "Luis Ferreira", "roxa", 3)]);
    const { resultados } = await rodar([{ studentId: "luis", belt: "marrom", degree: 0 }]);

    expect(resultados).toEqual([
      {
        studentId: "luis",
        nome: "Luis Ferreira",
        status: "graduado",
        de: "Roxa · 3º grau",
        para: "Marrom",
      },
    ]);
    expect(gravou(chamadas, "graduations", "insert")[0]?.args[0]).toEqual({
      student_id: "luis",
      belt: "marrom",
      degree: 0,
      graduated_on: "2026-11-03",
      awarded_by: "u-prof",
    });
    expect(gravou(chamadas, "students", "update")[0]?.args[0]).toEqual({
      belt: "marrom",
      degree: 0,
    });
    expect(gravou(chamadas, "students", "eq").map((c) => c.args)).toContainEqual(["id", "luis"]);
    expect(enfileirar).toHaveBeenCalledWith(
      expect.objectContaining({
        supabase: cliente,
        studentId: "luis",
        tipo: "graduacao",
        evento: "g1",
        variaveis: { faixa: "Marrom" },
      }),
    );
  });

  it("o_aviso_mostra_o_grau_quando_ha", async () => {
    const { rodar } = montar([aluno("a", "Ana", "azul", 0)]);
    await rodar([{ studentId: "a", belt: "azul", degree: 2 }]);
    expect(enfileirar.mock.calls[0]?.[0]).toMatchObject({ variaveis: { faixa: "Azul · 2º grau" } });
  });

  it("varios_alunos_cada_um_com_sua_faixa_luis_marrom_leo_preta_lincon_branca", async () => {
    const { rodar, chamadas } = montar([
      aluno("luis", "Luis", "roxa", 2),
      aluno("leo", "Leo", "marrom", 1),
      aluno("lincon", "Lincon", "azul", 0),
    ]);
    const { resultados } = await rodar(
      [
        { studentId: "luis", belt: "marrom", degree: 0 },
        { studentId: "leo", belt: "preta", degree: 0 },
        { studentId: "lincon", belt: "branca", degree: 0 },
      ],
      { permitirRetrocesso: false },
    );
    expect(resultados.map((r) => [r.studentId, r.status, r.motivo])).toEqual([
      ["luis", "graduado", undefined],
      ["leo", "graduado", undefined],
      ["lincon", "recusado", "retrocesso"],
    ]);
    // quem foi recusado não grava nada
    const inseridos = gravou(chamadas, "graduations", "insert").map(
      (c) => (c.args[0] as { student_id: string }).student_id,
    );
    expect(inseridos).toEqual(["luis", "leo"]);
    expect(enfileirar).toHaveBeenCalledTimes(2);
  });

  it("retrocesso_so_com_a_opcao_explicita", async () => {
    const { rodar, chamadas } = montar([aluno("lincon", "Lincon", "azul", 0)]);
    const { resultados } = await rodar([{ studentId: "lincon", belt: "branca", degree: 0 }], {
      permitirRetrocesso: true,
    });
    expect(resultados[0]).toMatchObject({ status: "graduado" });
    expect(gravou(chamadas, "graduations", "insert")).toHaveLength(1);
  });

  it("igual_e_grau_invalido_sao_recusados_mesmo_permitindo_retrocesso", async () => {
    const { rodar, chamadas } = montar([
      aluno("a", "Ana", "azul", 1),
      aluno("b", "Bia", "azul", 1),
    ]);
    const { resultados } = await rodar(
      [
        { studentId: "a", belt: "azul", degree: 1 },
        { studentId: "b", belt: "roxa", degree: 9 },
      ],
      { permitirRetrocesso: true },
    );
    expect(resultados.map((r) => [r.status, r.motivo])).toEqual([
      ["recusado", "igual"],
      ["recusado", "grau_invalido"],
    ]);
    expect(gravou(chamadas, "graduations", "insert")).toHaveLength(0);
    expect(gravou(chamadas, "students", "update")).toHaveLength(0);
  });

  it("aluno_nao_encontrado_vira_erro_e_nao_para_os_outros", async () => {
    const { rodar } = montar([aluno("a", "Ana", "branca", 0)]);
    const { resultados } = await rodar([
      { studentId: "fantasma", belt: "azul", degree: 0 },
      { studentId: "a", belt: "azul", degree: 0 },
    ]);
    expect(resultados.map((r) => r.status)).toEqual(["erro", "graduado"]);
    expect(resultados[0]?.erro).toMatch(/n[ãa]o encontrado/i);
  });

  it("falha_ao_inserir_vira_erro_do_aluno_sem_atualizar_a_faixa_e_os_outros_seguem", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    let n = 0;
    const { rodar, chamadas } = montar(
      [aluno("a", "Ana", "branca", 0), aluno("b", "Bia", "branca", 0)],
      {
        graduacoes: (metodos) =>
          metodos.includes("insert")
            ? ++n === 1
              ? { error: { message: "violação" } }
              : { data: { id: "g2" } }
            : {},
      },
    );
    const { resultados } = await rodar([
      { studentId: "a", belt: "azul", degree: 0 },
      { studentId: "b", belt: "azul", degree: 0 },
    ]);
    expect(resultados.map((r) => r.status)).toEqual(["erro", "graduado"]);
    expect(resultados[0]?.erro).toContain("violação");
    const atualizados = gravou(chamadas, "students", "eq").map((c) => c.args[1]);
    expect(atualizados).toEqual(["b"]);
  });

  it("se_a_faixa_do_aluno_nao_atualiza_desfaz_o_registro_da_graduacao_e_nao_avisa", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const { rodar, chamadas } = montar([aluno("a", "Ana", "branca", 0)], {
      atualizar: { error: { message: "sem permissão" } } as never,
    });
    const { resultados } = await rodar([{ studentId: "a", belt: "azul", degree: 0 }]);
    expect(resultados[0]).toMatchObject({
      status: "erro",
      erro: expect.stringContaining("sem permissão"),
    });
    expect(gravou(chamadas, "graduations", "delete")).toHaveLength(1);
    expect(gravou(chamadas, "graduations", "eq").map((c) => c.args)).toContainEqual(["id", "g1"]);
    expect(enfileirar).not.toHaveBeenCalled();
  });

  it("falha_do_aviso_e_logada_e_nao_desfaz_a_graduacao", async () => {
    const erro = vi.spyOn(console, "error").mockImplementation(() => {});
    enfileirar.mockRejectedValueOnce(new Error("fila fora do ar"));
    const { rodar, chamadas } = montar([aluno("a", "Ana", "branca", 0)]);
    const { resultados } = await rodar([{ studentId: "a", belt: "azul", degree: 0 }]);
    expect(resultados[0]).toMatchObject({ status: "graduado" });
    expect(erro).toHaveBeenCalled();
    expect(gravou(chamadas, "graduations", "delete")).toHaveLength(0);
  });

  it("sem_professor_grava_awarded_by_nulo", async () => {
    const { rodar, chamadas } = montar([aluno("a", "Ana", "branca", 0)]);
    await rodar([{ studentId: "a", belt: "azul", degree: 0 }], { awardedBy: null });
    expect(gravou(chamadas, "graduations", "insert")[0]?.args[0]).toMatchObject({
      awarded_by: null,
    });
  });

  it("linhas_repetidas_do_mesmo_aluno_valem_so_a_primeira", async () => {
    const { rodar, chamadas } = montar([aluno("a", "Ana", "branca", 0)]);
    const { resultados } = await rodar([
      { studentId: "a", belt: "azul", degree: 0 },
      { studentId: "a", belt: "roxa", degree: 0 },
    ]);
    expect(resultados).toHaveLength(1);
    expect(gravou(chamadas, "graduations", "insert")).toHaveLength(1);
  });

  it("data_mal_formada_recusa_o_lote_inteiro", async () => {
    const { rodar, chamadas } = montar([aluno("a", "Ana", "branca", 0)]);
    await expect(
      rodar([{ studentId: "a", belt: "azul", degree: 0 }], { dataISO: "03/11/2026" }),
    ).rejects.toThrow(/data/i);
    expect(gravou(chamadas, "graduations", "insert")).toHaveLength(0);
  });

  it.each(["2026-02-30", "2026-13-01", "2026-00-10"])(
    "data_impossivel_%s_recusa_o_lote_inteiro",
    async (dataISO) => {
      const { rodar, chamadas } = montar([aluno("a", "Ana", "branca", 0)]);
      await expect(
        rodar([{ studentId: "a", belt: "azul", degree: 0 }], { dataISO }),
      ).rejects.toThrow(/data/i);
      expect(gravou(chamadas, "graduations", "insert")).toHaveLength(0);
    },
  );

  it("data_futura_em_brasilia_recusa_mas_hoje_e_ontem_valem", async () => {
    const { rodar, chamadas } = montar([aluno("a", "Ana", "branca", 0)]);
    await expect(
      rodar([{ studentId: "a", belt: "azul", degree: 0 }], { dataISO: "2026-11-04" }),
    ).rejects.toThrow(/futura/i);
    expect(gravou(chamadas, "graduations", "insert")).toHaveLength(0);
    // AGORA = 03/11 12:00 em Brasília
    const hoje = await rodar([{ studentId: "a", belt: "azul", degree: 0 }], {
      dataISO: "2026-11-03",
    });
    expect(hoje.resultados[0]?.status).toBe("graduado");
    const ontem = await rodar([{ studentId: "a", belt: "azul", degree: 0 }], {
      dataISO: "2026-10-01",
    });
    expect(ontem.resultados[0]?.status).toBe("graduado");
  });

  it("lote_vazio_recusa", async () => {
    const { rodar } = montar([]);
    await expect(rodar([])).rejects.toThrow(/pelo menos um/i);
  });

  it("erro_na_leitura_dos_alunos_derruba_o_lote", async () => {
    const f = fakeSupabase({ students: { error: { message: "rls" } } });
    await expect(
      graduarEmLote({
        supabase: f.cliente,
        linhas: [{ studentId: "a", belt: "azul", degree: 0 }],
        dataISO: "2026-11-03",
        awardedBy: null,
        permitirRetrocesso: false,
        agora: AGORA,
      }),
    ).rejects.toBeDefined();
  });

  it("le_os_alunos_em_lotes_de_100_ids_para_a_url_nao_estourar", async () => {
    const ids = Array.from({ length: 250 }, (_, i) => `s${i}`);
    const { rodar, chamadas } = montar(ids.map((id) => aluno(id, `Aluno ${id}`, "branca", 0)));
    const { resultados } = await rodar(
      ids.map((studentId) => ({ studentId, belt: "azul", degree: 0 })),
    );
    const consultas = gravou(chamadas, "students", "in");
    expect(consultas.map((c) => (c.args[1] as string[]).length)).toEqual([100, 100, 50]);
    expect(consultas.flatMap((c) => c.args[1] as string[])).toEqual(ids);
    expect(resultados).toHaveLength(250);
    expect(resultados.every((r) => r.status === "graduado")).toBe(true);
  });
});

describe("podeGraduar", () => {
  it("so_a_administracao_pode_e_a_consulta_filtra_pelo_usuario_e_pelos_papeis_de_admin", async () => {
    const f = fakeSupabase({ user_roles: { data: { role: "admin" } } });
    expect(await podeGraduar(f.cliente, "u1")).toBe(true);
    expect(gravou(f.chamadas, "user_roles", "eq").map((c) => c.args)).toContainEqual([
      "user_id",
      "u1",
    ]);
    expect(gravou(f.chamadas, "user_roles", "in")[0]?.args).toEqual([
      "role",
      ["admin", "admin_master"],
    ]);
  });

  it("quem_nao_tem_papel_nao_pode", async () => {
    const f = fakeSupabase({ user_roles: { data: null } });
    expect(await podeGraduar(f.cliente, "u1")).toBe(false);
  });

  it("erro_na_consulta_nega_em_vez_de_liberar", async () => {
    const f = fakeSupabase({ user_roles: { error: { message: "falha" } } });
    expect(await podeGraduar(f.cliente, "u1")).toBe(false);
  });
});
