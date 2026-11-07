import { describe, expect, it } from "vitest";
import { carregarEvolucao } from "./carregar-evolucao";

interface Chamada {
  tabela: string;
  metodo: string;
  args: unknown[];
}

interface RespostaTab {
  data?: unknown;
  count?: number | null;
  error?: unknown;
}

/** Como o `fakeSupabase`, mas devolve também `count` (consultas `head` não trazem linhas). */
function fakeComContagem(respostas: Record<string, RespostaTab | ((m: string[]) => RespostaTab)>) {
  const chamadas: Chamada[] = [];
  const from = (tabela: string) => {
    const metodos: string[] = [];
    const cadeia: unknown = new Proxy(
      {},
      {
        get(_alvo, prop: string) {
          if (prop === "then") {
            const cfg = respostas[tabela];
            const r = (typeof cfg === "function" ? cfg(metodos) : cfg) ?? {};
            return (resolve: (v: unknown) => void) =>
              resolve({ data: r.data ?? null, count: r.count ?? null, error: r.error ?? null });
          }
          return (...args: unknown[]) => {
            metodos.push(prop);
            chamadas.push({ tabela, metodo: prop, args });
            return cadeia;
          };
        },
      },
    );
    return cadeia;
  };
  return { cliente: { from } as never, chamadas };
}

const ALUNO = { id: "s1", belt: "branca" as const, degree: 0, created_at: "2025-01-10T15:00:00Z" };
const HOJE = "2026-11-03";

describe("carregarEvolucao", () => {
  it("junta_regra_graduacao_e_presencas", async () => {
    const f = fakeComContagem({
      graduations: { data: { graduated_on: "2026-06-03" } },
      enrollments: { data: { start_date: "2025-01-20" } },
      graduation_rules: { data: { aulas_para_proxima: 100, meses_minimos: 12 } },
      attendance: (m) =>
        !m.includes("lte")
          ? { count: 40 }
          : {
              data: [
                { attended_on: "2026-01-05" },
                { attended_on: "2026-05-05" },
                { attended_on: "2026-11-03" },
              ],
            },
    });
    const r = await carregarEvolucao({ supabase: f.cliente, aluno: ALUNO, hojeISO: HOJE });
    expect(r.evolucao).toMatchObject({
      aulasFeitas: 40,
      aulasNecessarias: 100,
      percentual: 40,
      mesesDesdeUltima: 5,
      mesesMinimosOk: false,
      proximaFaixa: "azul",
      pronto: false,
    });
    expect(r.presencasNoAno).toBe(3);
  });

  it("presencas_desde_a_ultima_graduacao_contam_so_dias_depois_dela", async () => {
    const f = fakeComContagem({
      graduations: { data: { graduated_on: "2026-06-03" } },
      enrollments: { data: { start_date: "2025-01-20" } },
      graduation_rules: { data: null },
      attendance: (m) => (!m.includes("lte") ? { count: 7 } : { data: [] }),
    });
    await carregarEvolucao({ supabase: f.cliente, aluno: ALUNO, hojeISO: HOJE });
    const contagem = f.chamadas.filter((c) => c.tabela === "attendance" && c.metodo === "gt");
    expect(contagem).toEqual([
      { tabela: "attendance", metodo: "gt", args: ["attended_on", "2026-06-03"] },
    ]);
  });

  it("sem_graduacao_conta_todas_as_presencas_e_o_tempo_vem_da_primeira_matricula", async () => {
    const f = fakeComContagem({
      graduations: { data: null },
      enrollments: { data: { start_date: "2025-11-03" } },
      graduation_rules: { data: { aulas_para_proxima: 120, meses_minimos: 12 } },
      attendance: (m) => (!m.includes("lte") ? { count: 130 } : { data: [] }),
    });
    const r = await carregarEvolucao({ supabase: f.cliente, aluno: ALUNO, hojeISO: HOJE });
    expect(f.chamadas.filter((c) => c.metodo === "gt")).toHaveLength(0);
    expect(r.evolucao).toMatchObject({ mesesDesdeUltima: 12, pronto: true, percentual: 100 });
  });

  it("sem_matricula_usa_a_data_de_criacao_do_aluno_em_brasilia", async () => {
    const f = fakeComContagem({
      graduations: { data: null },
      enrollments: { data: null },
      graduation_rules: { data: { aulas_para_proxima: 120, meses_minimos: 12 } },
      attendance: (m) => (!m.includes("lte") ? { count: 0 } : { data: [] }),
    });
    // 2025-11-04T01:00Z ainda é 03/11 em Brasília
    const r = await carregarEvolucao({
      supabase: f.cliente,
      aluno: { ...ALUNO, created_at: "2025-11-04T01:00:00Z" },
      hojeISO: HOJE,
    });
    expect(r.evolucao.mesesDesdeUltima).toBe(12);
  });

  it("sem_regra_so_traz_as_presencas", async () => {
    const f = fakeComContagem({
      graduations: { data: null },
      enrollments: { data: null },
      graduation_rules: { data: null },
      attendance: (m) =>
        !m.includes("lte") ? { count: 9 } : { data: [{ attended_on: "2026-02-02" }] },
    });
    const r = await carregarEvolucao({ supabase: f.cliente, aluno: ALUNO, hojeISO: HOJE });
    expect(r.evolucao).toMatchObject({ aulasFeitas: 9, aulasNecessarias: null, pronto: false });
    expect(r.presencasNoAno).toBe(1);
  });

  it("consulta_a_regra_da_faixa_atual_e_as_presencas_do_ano_civil", async () => {
    const f = fakeComContagem({
      graduations: {},
      enrollments: {},
      graduation_rules: {},
      attendance: (m) => (!m.includes("lte") ? { count: 0 } : { data: [] }),
    });
    await carregarEvolucao({
      supabase: f.cliente,
      aluno: { ...ALUNO, belt: "azul" },
      hojeISO: HOJE,
    });
    expect(f.chamadas).toContainEqual({
      tabela: "graduation_rules",
      metodo: "eq",
      args: ["belt", "azul"],
    });
    expect(f.chamadas).toContainEqual({
      tabela: "attendance",
      metodo: "gte",
      args: ["attended_on", "2026-01-01"],
    });
    expect(f.chamadas).toContainEqual({
      tabela: "attendance",
      metodo: "lte",
      args: ["attended_on", "2026-12-31"],
    });
  });

  it("erro_de_consulta_propaga", async () => {
    const f = fakeComContagem({
      graduations: { error: { message: "banco fora" } },
      enrollments: {},
      graduation_rules: {},
      attendance: {},
    });
    await expect(
      carregarEvolucao({ supabase: f.cliente, aluno: ALUNO, hojeISO: HOJE }),
    ).rejects.toBeTruthy();
  });
});

describe("carregarEvolucao: referência é a faixa atual, não o último grau (revisão item 15)", () => {
  // `graduations` guarda também os graus (estrelas). Contar "desde a última graduação" zeraria a barra de progresso
  // até a próxima FAIXA a cada grau recebido. A referência é o dia em que o aluno recebeu a faixa atual.
  it("busca_a_graduacao_mais_antiga_da_faixa_atual", async () => {
    const f = fakeComContagem({
      graduations: { data: { graduated_on: "2025-12-01" } },
      enrollments: { data: { start_date: "2025-01-20" } },
      graduation_rules: { data: { aulas_para_proxima: 100, meses_minimos: 12 } },
      attendance: (m) => (!m.includes("lte") ? { count: 30 } : { data: [] }),
    });
    await carregarEvolucao({ supabase: f.cliente, aluno: ALUNO, hojeISO: HOJE });

    const grad = f.chamadas.filter((c) => c.tabela === "graduations");
    expect(grad.find((c) => c.metodo === "eq" && c.args[0] === "belt")?.args).toEqual([
      "belt",
      "branca",
    ]);
    expect(grad.find((c) => c.metodo === "order")?.args).toEqual([
      "graduated_on",
      { ascending: true },
    ]);
  });

  it("conta_as_presencas_depois_da_data_em_que_recebeu_a_faixa", async () => {
    const f = fakeComContagem({
      graduations: { data: { graduated_on: "2025-12-01" } },
      enrollments: { data: { start_date: "2025-01-20" } },
      graduation_rules: { data: { aulas_para_proxima: 100, meses_minimos: 12 } },
      attendance: (m) => (!m.includes("lte") ? { count: 30 } : { data: [] }),
    });
    const r = await carregarEvolucao({ supabase: f.cliente, aluno: ALUNO, hojeISO: HOJE });
    expect(f.chamadas.find((c) => c.tabela === "attendance" && c.metodo === "gt")?.args).toEqual([
      "attended_on",
      "2025-12-01",
    ]);
    expect(r.evolucao).toMatchObject({ aulasFeitas: 30, mesesDesdeUltima: 11 });
  });
});
