import { describe, expect, it, vi } from "vitest";
import { fakeSupabase, gravou } from "@/test/fake-supabase";
import { concederMedalhaManual, medalhasDoAluno } from "./quest-medalhas.server";

const base = {
  imagem: null,
  raridade: "bronze",
  perfil: "todos",
  gas_recompensa: 0,
  ativa: true,
  icone: "medal",
  descricao: "d",
};
const catalogo = [
  {
    ...base,
    id: "m-primeira",
    codigo: "primeira",
    nome: "Primeira Conquista",
    criterio_tipo: "presencas_total",
    criterio_valor: 1,
    ordem: 10,
  },
  {
    ...base,
    id: "m-guerreiro",
    codigo: "guerreiro",
    nome: "Guerreiro da Presença",
    criterio_tipo: "presencas_total",
    criterio_valor: 25,
    ordem: 20,
  },
  {
    ...base,
    id: "m-desafios",
    codigo: "desafios",
    nome: "Conquistador de Desafios",
    criterio_tipo: "desafios_aprovados",
    criterio_valor: 10,
    perfil: "kids",
    ordem: 30,
  },
  {
    ...base,
    id: "m-evento",
    codigo: "evento",
    nome: "Presença em Evento",
    criterio_tipo: "manual",
    criterio_valor: 1,
    raridade: "especial",
    ordem: 40,
  },
  {
    ...base,
    id: "m-desligada",
    codigo: "desligada",
    nome: "Desligada",
    criterio_tipo: "presencas_total",
    criterio_valor: 1,
    ativa: false,
    ordem: 50,
  },
];

const datas = ["2026-12-02", "2026-12-01", "2026-11-24"];
const quando = "2026-12-04T15:00:00+00:00";

function montar(
  opcoes: {
    conquistas?: unknown[];
    gravadas?: unknown[];
    erroUpsert?: unknown;
    desafios?: number;
    graduacoes?: number;
    catalogo?: unknown[];
  } = {},
) {
  return fakeSupabase({
    quest_medalhas: { data: opcoes.catalogo ?? catalogo },
    quest_conquistas: (m) =>
      m.includes("upsert")
        ? opcoes.erroUpsert
          ? { error: opcoes.erroUpsert }
          : { data: opcoes.gravadas ?? [] }
        : { data: opcoes.conquistas ?? [] },
    quest_desafios: { count: opcoes.desafios ?? 0 },
    graduations: { count: opcoes.graduacoes ?? 0 },
    "rpc:creditar_gas": { data: true },
  });
}

describe("medalhasDoAluno", () => {
  it("concede o que o aluno merece, só uma vez, e marca como nova", async () => {
    const sb = montar({ gravadas: [{ medalha_id: "m-primeira", conquistada_em: quando }] });
    const r = await medalhasDoAluno({
      supabase: sb.cliente,
      studentId: "a1",
      tipo: "adulto",
      datas,
    });
    const grav = gravou(sb.chamadas, "quest_conquistas", "upsert");
    expect(grav).toHaveLength(1);
    expect(grav[0]!.args[0]).toEqual([
      { student_id: "a1", medalha_id: "m-primeira", origem: "automatica" },
    ]);
    expect(grav[0]!.args[1]).toEqual({
      onConflict: "student_id,medalha_id",
      ignoreDuplicates: true,
    });
    const primeira = r!.lista.find((m) => m.id === "m-primeira")!;
    expect(primeira).toMatchObject({
      conquistada: true,
      nova: true,
      conquistadaEm: "2026-12-04",
      percentual: 100,
    });
    expect(r!.conquistadas).toBe(1);
  });

  it("quadro: bloqueadas com progresso, sem as Kids para adulto, sem manual automático e sem as desligadas", async () => {
    const sb = montar({ gravadas: [{ medalha_id: "m-primeira", conquistada_em: quando }] });
    const r = await medalhasDoAluno({
      supabase: sb.cliente,
      studentId: "a1",
      tipo: "adulto",
      datas,
    });
    expect(r!.lista.map((m) => m.id)).toEqual(["m-primeira", "m-guerreiro", "m-evento"]);
    expect(r!.lista.find((m) => m.id === "m-guerreiro")).toMatchObject({
      conquistada: false,
      nova: false,
      atual: 3,
      alvo: 25,
      percentual: 12,
      criterio: "Chegar a 25 presenças",
    });
    expect(r!.lista.find((m) => m.id === "m-evento")).toMatchObject({
      manual: true,
      conquistada: false,
      atual: null,
    });
    expect(r!.total).toBe(3);
  });

  it("criança vê a medalha de desafios e a conquista com 10 desafios aprovados", async () => {
    const sb = montar({
      desafios: 10,
      gravadas: [
        { medalha_id: "m-primeira", conquistada_em: quando },
        { medalha_id: "m-desafios", conquistada_em: quando },
      ],
    });
    const r = await medalhasDoAluno({ supabase: sb.cliente, studentId: "k1", tipo: "kids", datas });
    expect(gravou(sb.chamadas, "quest_conquistas", "upsert")[0]!.args[0]).toEqual([
      { student_id: "k1", medalha_id: "m-primeira", origem: "automatica" },
      { student_id: "k1", medalha_id: "m-desafios", origem: "automatica" },
    ]);
    expect(r!.lista.find((m) => m.id === "m-desafios")).toMatchObject({
      conquistada: true,
      nova: true,
    });
  });

  it("não repete o que já foi conquistado: nada é gravado e nada é 'nova'", async () => {
    const sb = montar({
      conquistas: [{ medalha_id: "m-primeira", conquistada_em: "2026-11-24T10:00:00+00:00" }],
    });
    const r = await medalhasDoAluno({
      supabase: sb.cliente,
      studentId: "a1",
      tipo: "adulto",
      datas,
    });
    expect(gravou(sb.chamadas, "quest_conquistas", "upsert")).toHaveLength(0);
    expect(r!.lista.find((m) => m.id === "m-primeira")).toMatchObject({
      conquistada: true,
      nova: false,
      conquistadaEm: "2026-11-24",
    });
  });

  it("corrida entre duas telas abertas: a gravação não devolve linha nova e nada vira 'nova' (sem festa em dobro)", async () => {
    const sb = montar({ gravadas: [] });
    const r = await medalhasDoAluno({
      supabase: sb.cliente,
      studentId: "a1",
      tipo: "adulto",
      datas,
    });
    expect(r!.lista.every((m) => !m.nova)).toBe(true);
  });

  it("medalha desligada que o aluno já tem continua aparecendo", async () => {
    const sb = montar({
      conquistas: [{ medalha_id: "m-desligada", conquistada_em: "2026-10-01T10:00:00+00:00" }],
      gravadas: [],
    });
    const r = await medalhasDoAluno({
      supabase: sb.cliente,
      studentId: "a1",
      tipo: "adulto",
      datas,
    });
    expect(r!.lista.find((m) => m.id === "m-desligada")).toMatchObject({ conquistada: true });
  });

  it("recompensa em GÁS: credita uma vez com chave única por aluno+medalha, ANTES de gravar a conquista", async () => {
    const sb = montar({
      catalogo: [{ ...catalogo[0], gas_recompensa: 5 }],
      gravadas: [{ medalha_id: "m-primeira", conquistada_em: quando }],
    });
    await medalhasDoAluno({ supabase: sb.cliente, studentId: "a1", tipo: "adulto", datas });
    const rpc = sb.chamadas.filter((c) => c.tabela === "rpc:creditar_gas");
    expect(rpc).toHaveLength(1);
    expect(rpc[0]!.args[0]).toMatchObject({
      _student: "a1",
      _origem: "medalha",
      _quantidade: 5,
      _chave: "medalha:m-primeira:a1",
    });
    expect(sb.chamadas.findIndex((c) => c.tabela === "rpc:creditar_gas")).toBeLessThan(
      sb.chamadas.findIndex((c) => c.tabela === "quest_conquistas" && c.metodo === "upsert"),
    );
  });

  it("sem recompensa (padrão 0): não mexe no GÁS", async () => {
    const sb = montar({ gravadas: [{ medalha_id: "m-primeira", conquistada_em: quando }] });
    await medalhasDoAluno({ supabase: sb.cliente, studentId: "a1", tipo: "adulto", datas });
    expect(sb.chamadas.some((c) => c.tabela === "rpc:creditar_gas")).toBe(false);
  });

  it("falha ao gravar a conquista não derruba a tela: o quadro sai sem 'nova'", async () => {
    const erro = vi.spyOn(console, "error").mockImplementation(() => {});
    const sb = montar({ erroUpsert: new Error("falha") });
    const r = await medalhasDoAluno({
      supabase: sb.cliente,
      studentId: "a1",
      tipo: "adulto",
      datas,
    });
    expect(r!.conquistadas).toBe(0);
    expect(r!.lista.every((m) => !m.nova)).toBe(true);
    erro.mockRestore();
  });

  it("migration ainda não aplicada: devolve null (a tela mostra 'em breve')", async () => {
    const sb = fakeSupabase({ quest_medalhas: { error: { code: "PGRST205" } } });
    expect(
      await medalhasDoAluno({ supabase: sb.cliente, studentId: "a1", tipo: "adulto", datas }),
    ).toBeNull();
  });

  it("outro erro do banco não vira dado falso: propaga", async () => {
    const sb = fakeSupabase({ quest_medalhas: { error: new Error("falha") } });
    await expect(
      medalhasDoAluno({ supabase: sb.cliente, studentId: "a1", tipo: "adulto", datas }),
    ).rejects.toThrow("falha");
  });

  it("toda busca de conquistas, desafios e graduações é só pelo aluno informado", async () => {
    const sb = montar();
    await medalhasDoAluno({ supabase: sb.cliente, studentId: "a1", tipo: "adulto", datas });
    const eqs = sb.chamadas.filter(
      (c) =>
        ["quest_conquistas", "quest_desafios", "graduations"].includes(c.tabela) &&
        c.metodo === "eq" &&
        c.args[0] === "student_id",
    );
    expect(eqs).toHaveLength(3);
    for (const e of eqs) expect(e.args[1]).toBe("a1");
  });

  it("graduação confirmada (1 registro) libera Evolução Progressiva; imagem insegura é descartada", async () => {
    const sb = montar({
      graduacoes: 1,
      catalogo: [
        {
          ...base,
          id: "m-evo",
          codigo: "evo",
          nome: "Evolução Progressiva",
          criterio_tipo: "graduacoes",
          criterio_valor: 1,
          imagem: "javascript:alert(1)",
          ordem: 1,
        },
      ],
      gravadas: [{ medalha_id: "m-evo", conquistada_em: quando }],
    });
    const r = await medalhasDoAluno({
      supabase: sb.cliente,
      studentId: "a1",
      tipo: "adulto",
      datas,
    });
    expect(r!.lista[0]).toMatchObject({ conquistada: true, nova: true, imagem: null });
  });
});

describe("concederMedalhaManual", () => {
  const montarManual = (o: { medalha?: unknown; aluno?: unknown; gravadas?: unknown[] }) =>
    fakeSupabase({
      quest_medalhas: { data: o.medalha === undefined ? catalogo[3] : o.medalha },
      students: { data: o.aluno === undefined ? { id: "a1" } : o.aluno },
      quest_conquistas: { data: o.gravadas ?? [{ medalha_id: "m-evento" }] },
      "rpc:creditar_gas": { data: true },
    });
  const conceder = (sb: ReturnType<typeof montarManual>) =>
    concederMedalhaManual({
      supabase: sb.cliente,
      studentId: "a1",
      medalhaId: "m-evento",
      concedidaPor: "admin-1",
    });

  it("concede e guarda quem concedeu", async () => {
    const sb = montarManual({});
    expect(await conceder(sb)).toEqual({ ok: true, jaTinha: false, medalha: "Presença em Evento" });
    expect(gravou(sb.chamadas, "quest_conquistas", "upsert")[0]!.args[0]).toEqual({
      student_id: "a1",
      medalha_id: "m-evento",
      origem: "manual",
      concedida_por: "admin-1",
    });
  });

  it("conceder de novo não duplica e avisa que já tinha", async () => {
    const sb = montarManual({ gravadas: [] });
    expect(await conceder(sb)).toMatchObject({ ok: true, jaTinha: true });
  });

  it("medalha inexistente, desligada ou aluno inexistente são recusados sem gravar", async () => {
    const a = montarManual({ medalha: null });
    expect(await conceder(a)).toEqual({ ok: false, motivo: "medalha_nao_encontrada" });
    const b = montarManual({ medalha: catalogo[4] });
    expect(await conceder(b)).toEqual({ ok: false, motivo: "medalha_inativa" });
    const c = montarManual({ aluno: null });
    expect(await conceder(c)).toEqual({ ok: false, motivo: "aluno_nao_encontrado" });
    for (const sb of [a, b, c])
      expect(gravou(sb.chamadas, "quest_conquistas", "upsert")).toHaveLength(0);
  });
});
