import { beforeEach, describe, expect, it, vi } from "vitest";
import { fakeSupabase } from "@/test/fake-supabase";
import { PARAMETROS_PADRAO } from "@/lib/quest-parametros";
import { graduacaoDoAluno, prontosParaAvaliar } from "./graduacao-quest.server";
import { limparCacheDosParametros, lerParametros } from "./quest-parametros.server";
import { questDoUsuario } from "./checkmat-quest.server";
import { rankingDoQuest } from "./ranking-quest.server";

beforeEach(() => limparCacheDosParametros());

describe("lerParametros", () => {
  it("lê a linha da administração", async () => {
    const sb = fakeSupabase({
      quest_parametros: {
        data: {
          gas_por_presenca: 15,
          meses_por_ciclo: 3,
          temporada_meses: 6,
          ranking_tamanho: 20,
          ranking_kids_ativo: false,
        },
      },
    });
    expect(await lerParametros(sb.cliente, { semCache: true })).toEqual({
      gasPorPresenca: 15,
      mesesPorCiclo: 3,
      temporadaMeses: 6,
      rankingTamanho: 20,
      rankingKidsAtivo: false,
    });
  });

  it("sem linha, ou com valores inválidos, voltam os padrões de sempre (nunca derruba o jogo)", async () => {
    expect(
      await lerParametros(fakeSupabase({ quest_parametros: { data: null } }).cliente, {
        semCache: true,
      }),
    ).toEqual(PARAMETROS_PADRAO);
    expect(
      await lerParametros(
        fakeSupabase({ quest_parametros: { data: { gas_por_presenca: -1, temporada_meses: 7 } } })
          .cliente,
        { semCache: true },
      ),
    ).toEqual(PARAMETROS_PADRAO);
  });

  it("migration ainda não aplicada: padrões, sem barulho; outro erro do banco: padrões e registra no log", async () => {
    const erro = vi.spyOn(console, "error").mockImplementation(() => {});
    expect(
      await lerParametros(
        fakeSupabase({ quest_parametros: { error: { code: "PGRST205" } } }).cliente,
        { semCache: true },
      ),
    ).toEqual(PARAMETROS_PADRAO);
    expect(erro).not.toHaveBeenCalled();
    expect(
      await lerParametros(
        fakeSupabase({ quest_parametros: { error: new Error("falha") } }).cliente,
        { semCache: true },
      ),
    ).toEqual(PARAMETROS_PADRAO);
    expect(erro).toHaveBeenCalledTimes(1);
    erro.mockRestore();
  });

  it("guarda o resultado por um minuto; limpar o cache (ou semCache) lê de novo", async () => {
    const sb = fakeSupabase({ quest_parametros: { data: { gas_por_presenca: 20 } } });
    await lerParametros(sb.cliente);
    await lerParametros(sb.cliente);
    expect(
      sb.chamadas.filter((c) => c.tabela === "quest_parametros" && c.metodo === "select"),
    ).toHaveLength(1);
    limparCacheDosParametros();
    await lerParametros(sb.cliente);
    expect(
      sb.chamadas.filter((c) => c.tabela === "quest_parametros" && c.metodo === "select"),
    ).toHaveLength(2);
    await lerParametros(sb.cliente, { semCache: true });
    expect(
      sb.chamadas.filter((c) => c.tabela === "quest_parametros" && c.metodo === "select"),
    ).toHaveLength(3);
  });

  it("erro do banco não fica guardado no cache (a próxima leitura tenta de novo)", async () => {
    const erro = vi.spyOn(console, "error").mockImplementation(() => {});
    const sb = fakeSupabase({ quest_parametros: { error: new Error("falha") } });
    await lerParametros(sb.cliente);
    await lerParametros(sb.cliente);
    expect(
      sb.chamadas.filter((c) => c.tabela === "quest_parametros" && c.metodo === "select"),
    ).toHaveLength(2);
    erro.mockRestore();
  });
});

describe("os parâmetros mudam o jogo (e os padrões não mudam nada)", () => {
  const AGORA = new Date("2026-12-10T15:00:00Z");
  const kid = {
    id: "k1",
    full_name: "Pedro Souza",
    belt: "cinza",
    degree: 2,
    created_at: "2025-01-01",
    birth_date: "2016-05-10",
  };

  function jogo(parametros: Record<string, unknown> | null) {
    return fakeSupabase({
      students: (m) =>
        m.includes("maybeSingle")
          ? { data: { status: "ativo", ranking_responsavel_ok: true } }
          : { data: [kid] },
      guardians: { data: [] },
      user_roles: { data: [{ role: "student" }] },
      attendance: {
        data: [
          { attended_on: "2026-12-08" },
          { attended_on: "2026-12-09" },
          { attended_on: "2026-12-10" },
        ],
      },
      gas_extrato: { data: [] },
      graduations: { data: [{ belt: "cinza", degree: 2, graduated_on: "2026-09-10" }] },
      quest_parametros: { data: parametros },
    });
  }

  it("GÁS por presença: o saldo derivado das presenças usa o valor configurado", async () => {
    const padrao = await questDoUsuario({
      supabase: jogo(null).cliente,
      userId: "u1",
      agora: AGORA,
    });
    expect(padrao.alunos[0]!.gas).toBe(30);
    expect(padrao.parametros.gasPorPresenca).toBe(10);
    const com15 = await questDoUsuario({
      supabase: jogo({ gas_por_presenca: 15 }).cliente,
      userId: "u1",
      agora: AGORA,
    });
    expect(com15.alunos[0]!.gas).toBe(45);
    expect(com15.parametros.gasPorPresenca).toBe(15);
  });

  it("meses do ciclo: o fim do ciclo e o resultado acompanham a configuração", async () => {
    const padrao = await questDoUsuario({
      supabase: jogo(null).cliente,
      userId: "u1",
      agora: AGORA,
    });
    expect(padrao.alunos[0]!.graduacao!.ciclo).toMatchObject({
      mesesPorCiclo: 4,
      fimISO: "2027-01-10",
      cicloCompleto: false,
    });
    const tres = await questDoUsuario({
      supabase: jogo({ meses_por_ciclo: 3 }).cliente,
      userId: "u1",
      agora: AGORA,
    });
    expect(tres.alunos[0]!.graduacao!.ciclo).toMatchObject({
      mesesPorCiclo: 3,
      fimISO: "2026-12-10",
      cicloCompleto: true,
      prontoParaAvaliar: true,
    });
  });

  it("graduacaoDoAluno e prontosParaAvaliar aceitam a duração do ciclo", async () => {
    const aluno = {
      id: "k1",
      belt: "cinza" as const,
      degree: 2,
      created_at: "2025-01-01T12:00:00Z",
      birth_date: "2016-05-10",
    };
    const sb = fakeSupabase({
      graduations: { data: [{ belt: "cinza", degree: 2, graduated_on: "2026-09-10" }] },
      enrollments: { data: null },
      attendance: {},
    });
    expect(
      (
        await graduacaoDoAluno({
          supabase: sb.cliente,
          aluno,
          hoje: "2026-12-10",
          mesesPorCiclo: 3,
        })
      ).ciclo.prontoParaAvaliar,
    ).toBe(true);
    expect(
      (await graduacaoDoAluno({ supabase: sb.cliente, aluno, hoje: "2026-12-10" })).ciclo
        .prontoParaAvaliar,
    ).toBe(false);

    const lista = (meses?: number) =>
      fakeSupabase({
        students: {
          data: [
            {
              id: "k1",
              full_name: "Pedro Souza",
              belt: "cinza",
              degree: 2,
              birth_date: "2016-05-10",
              created_at: "2025-01-01T12:00:00Z",
            },
          ],
        },
        graduations: { data: [{ student_id: "k1", graduated_on: "2026-09-10" }] },
        enrollments: { data: [] },
      }).cliente;
    expect(await prontosParaAvaliar({ supabase: lista(), agora: AGORA })).toEqual([]);
    expect(
      (await prontosParaAvaliar({ supabase: lista(3), agora: AGORA, mesesPorCiclo: 3 })).map(
        (p) => p.studentId,
      ),
    ).toEqual(["k1"]);
  });
});

describe("os parâmetros no ranking do Quest", () => {
  const AGORA = new Date("2026-12-10T15:00:00Z"); // quinta, 10/12
  const nasc = "2016-05-10";
  const alunos = Array.from({ length: 8 }, (_, i) => ({
    id: `k${i + 1}`,
    full_name: `Criança Nome${i + 1}`,
    belt: "cinza",
    degree: 0,
    created_at: "2025-01-01",
    birth_date: nasc,
  }));
  const presencas = alunos.map((a, i) => ({
    student_id: a.id,
    attended_on: i % 2 ? "2026-12-08" : "2026-12-09",
  }));

  function ranking(parametros: Record<string, unknown> | null) {
    return fakeSupabase({
      students: (m) =>
        m.includes("maybeSingle")
          ? { data: { status: "ativo", ranking_responsavel_ok: true } }
          : m.includes("range")
            ? { data: alunos }
            : { data: [alunos[0]] },
      guardians: { data: [] },
      guardian_students: { data: [] },
      attendance: { data: presencas },
      quest_parametros: { data: parametros },
    });
  }
  const rodar = (
    sb: ReturnType<typeof ranking>,
    periodo: "semana" | "mes" | "temporada" = "semana",
  ) =>
    rankingDoQuest({ supabase: sb.cliente, userId: "u1", studentId: "k1", periodo, agora: AGORA });

  it("tamanho da lista: mostra só as primeiras posições configuradas", async () => {
    expect((await rodar(ranking(null))).itens).toHaveLength(8);
    expect((await rodar(ranking({ ranking_tamanho: 5 }))).itens).toHaveLength(5);
    expect((await rodar(ranking({ ranking_tamanho: 5 }))).totalDeParticipantes).toBe(8);
  });

  it("temporada: a janela e as ligas seguem a duração configurada", async () => {
    expect((await rodar(ranking(null), "temporada")).de).toBe("2026-09-01"); // quadrimestre de set a dez
    expect((await rodar(ranking({ temporada_meses: 3 }), "temporada")).de).toBe("2026-10-01");
    expect((await rodar(ranking({ temporada_meses: 6 }), "temporada")).de).toBe("2026-07-01");
    expect((await rodar(ranking({ temporada_meses: 12 }), "temporada")).de).toBe("2026-01-01");
  });

  it("ranking Kids desligado: ninguém aparece, avisa que está desligado e não calcula nada", async () => {
    const sb = ranking({ ranking_kids_ativo: false });
    const r = await rodar(sb);
    expect(r).toMatchObject({
      categoria: "kids",
      ativo: false,
      itens: [],
      totalDeParticipantes: 0,
    });
    expect(r.eu).toMatchObject({ participa: false, posicao: null, posicaoSeria: null });
    expect(sb.chamadas.some((c) => c.tabela === "attendance")).toBe(false);
  });

  it("ligado (padrão): o ranking funciona como sempre e informa que está ativo", async () => {
    expect((await rodar(ranking(null))).ativo).toBe(true);
  });
});
