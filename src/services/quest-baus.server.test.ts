import { describe, expect, it, vi } from "vitest";
import { fakeSupabase, gravou } from "@/test/fake-supabase";
import {
  abrirBau,
  abrirBauDoUsuario,
  concederBauManual,
  recompensasDoAluno,
  revelarBau,
} from "./quest-baus.server";

const bronze = {
  id: "c-bronze",
  codigo: "bronze",
  nome: "Baú de Bronze",
  raridade: "bronze",
  intervalo_gas: 100,
  max_guardados: 5,
  gas_consolo: 10,
  ativa: true,
  ordem: 10,
};
const especial = {
  id: "c-especial",
  codigo: "especial",
  nome: "Baú Especial",
  raridade: "especial",
  intervalo_gas: null,
  max_guardados: 5,
  gas_consolo: 10,
  ativa: true,
  ordem: 40,
};
const item = (id: string, nome: string, extra: Record<string, unknown> = {}) => ({
  id,
  codigo: id,
  nome,
  slot: "chapeu",
  raridade: "bronze",
  icone: "crown",
  imagem: null,
  ativo: true,
  ordem: 10,
  ...extra,
});
const itens = [
  item("i-bone", "Boné Progressive"),
  item("i-oculos", "Óculos Retrô", { slot: "oculos", ordem: 20 }),
  item("i-desligado", "Desligado", { ativo: false }),
];

const baus = (...numeros: number[]) =>
  numeros.map((n) => ({
    id: `b${n}`,
    student_id: "a1",
    categoria_id: "c-bronze",
    numero: n,
    origem: "marco",
    aberto_em: null,
    item_id: null,
    revelado_em: null,
    liberado_em: "2026-12-01T10:00:00Z",
    gas_consolo: 0,
  }));

function montarQuadro(o: {
  saldo?: number;
  baus?: unknown[];
  gravados?: unknown[];
  erroUpsert?: unknown;
  donos?: unknown[];
  categorias?: unknown[];
  erroCat?: unknown;
}) {
  return fakeSupabase({
    quest_bau_categorias: o.erroCat
      ? { error: o.erroCat }
      : { data: o.categorias ?? [bronze, especial] },
    quest_itens: { data: itens },
    quest_baus: (m) =>
      m.includes("upsert")
        ? o.erroUpsert
          ? { error: o.erroUpsert }
          : { data: o.gravados ?? [] }
        : { data: o.baus ?? [] },
    quest_itens_aluno: { data: o.donos ?? [] },
  });
}

describe("recompensasDoAluno", () => {
  it("libera um baú a cada marco de GÁS e marca como novo", async () => {
    const sb = montarQuadro({ gravados: baus(1, 2, 3) });
    const r = await recompensasDoAluno({ supabase: sb.cliente, studentId: "a1", saldo: 340 });
    const up = gravou(sb.chamadas, "quest_baus", "upsert");
    expect(up).toHaveLength(1);
    expect((up[0]!.args[0] as Array<{ numero: number }>).map((l) => l.numero)).toEqual([1, 2, 3]);
    expect(up[0]!.args[0]).toEqual(
      expect.arrayContaining([
        { student_id: "a1", categoria_id: "c-bronze", numero: 1, origem: "marco" },
      ]),
    );
    expect(up[0]!.args[1]).toEqual({
      onConflict: "student_id,categoria_id,numero",
      ignoreDuplicates: true,
    });
    expect(r!.baus.map((b) => b.novo)).toEqual([true, true, true]);
    expect(r!.baus[0]).toMatchObject({
      categoria: "Baú de Bronze",
      raridade: "bronze",
      origem: "marco",
    });
  });

  it("não libera de novo o que já existe (idempotente) e mostra a próxima meta", async () => {
    const sb = montarQuadro({ baus: baus(1, 2, 3) });
    const r = await recompensasDoAluno({ supabase: sb.cliente, studentId: "a1", saldo: 340 });
    expect(gravou(sb.chamadas, "quest_baus", "upsert")).toHaveLength(0);
    expect(r!.baus).toHaveLength(3);
    expect(r!.baus.every((b) => !b.novo)).toBe(true);
    expect(r!.proximos).toEqual([
      {
        categoriaId: "c-bronze",
        categoria: "Baú de Bronze",
        raridade: "bronze",
        metaGas: 400,
        faltam: 60,
        percentual: 40,
        cheio: false,
      },
    ]);
  });

  it("limite de baús fechados guardados: aluno com muito GÁS recebe só até o teto", async () => {
    const sb = montarQuadro({ gravados: baus(1, 2, 3, 4, 5) });
    await recompensasDoAluno({ supabase: sb.cliente, studentId: "a1", saldo: 5000 });
    expect((gravou(sb.chamadas, "quest_baus", "upsert")[0]!.args[0] as unknown[]).length).toBe(5);
  });

  it("com o teto cheio, mostra 'cheio' (abra um para liberar o próximo) e não grava", async () => {
    const sb = montarQuadro({ baus: baus(1, 2, 3, 4, 5) });
    const r = await recompensasDoAluno({ supabase: sb.cliente, studentId: "a1", saldo: 5000 });
    expect(gravou(sb.chamadas, "quest_baus", "upsert")).toHaveLength(0);
    expect(r!.proximos[0]).toMatchObject({ cheio: true, faltam: 0 });
  });

  it("categoria manual (sem intervalo) nunca libera sozinha nem tem meta", async () => {
    const sb = montarQuadro({ categorias: [especial] });
    const r = await recompensasDoAluno({ supabase: sb.cliente, studentId: "a1", saldo: 99999 });
    expect(gravou(sb.chamadas, "quest_baus", "upsert")).toHaveLength(0);
    expect(r!.proximos).toEqual([]);
  });

  it("coleção: itens conquistados em cores, bloqueados à parte, e desligados só aparecem se o aluno já tem", async () => {
    const sb = montarQuadro({
      baus: [
        { ...baus(1)[0], aberto_em: "2026-12-02T10:00:00Z", item_id: "i-bone", revelado_em: null },
      ],
      donos: [{ item_id: "i-bone", obtido_em: "2026-12-02T10:00:00Z", bau_id: "b1" }],
    });
    const r = await recompensasDoAluno({ supabase: sb.cliente, studentId: "a1", saldo: 100 });
    expect(r!.colecao.map((i) => i.id)).toEqual(["i-bone", "i-oculos"]);
    expect(r!.colecao[0]).toMatchObject({
      obtido: true,
      obtidoEm: "2026-12-02",
      naoRevelado: true,
    });
    expect(r!.colecao[1]).toMatchObject({ obtido: false, naoRevelado: false });
    expect(r!.obtidos).toBe(1);
    expect(r!.totalItens).toBe(2);
  });

  it("resposta perdida: baú aberto e ainda não revelado volta como pendente (nada se perde)", async () => {
    const sb = montarQuadro({
      baus: [
        { ...baus(1)[0], aberto_em: "2026-12-02T10:00:00Z", item_id: "i-bone", revelado_em: null },
      ],
      donos: [{ item_id: "i-bone", obtido_em: "2026-12-02T10:00:00Z", bau_id: "b1" }],
    });
    const r = await recompensasDoAluno({ supabase: sb.cliente, studentId: "a1", saldo: 100 });
    expect(r!.baus).toHaveLength(0);
    expect(r!.pendentes).toEqual([
      {
        bauId: "b1",
        categoria: "Baú de Bronze",
        raridade: "bronze",
        item: expect.objectContaining({ id: "i-bone", nome: "Boné Progressive" }),
        gasConsolo: 0,
      },
    ]);
  });

  it("falha ao liberar não derruba a tela", async () => {
    const erro = vi.spyOn(console, "error").mockImplementation(() => {});
    const sb = montarQuadro({ erroUpsert: new Error("falha") });
    const r = await recompensasDoAluno({ supabase: sb.cliente, studentId: "a1", saldo: 340 });
    expect(r!.baus).toEqual([]);
    erro.mockRestore();
  });

  it("migration ainda não aplicada: null; outro erro propaga", async () => {
    expect(
      await recompensasDoAluno({
        supabase: montarQuadro({ erroCat: { code: "PGRST205" } }).cliente,
        studentId: "a1",
        saldo: 100,
      }),
    ).toBeNull();
    await expect(
      recompensasDoAluno({
        supabase: montarQuadro({ erroCat: new Error("falha") }).cliente,
        studentId: "a1",
        saldo: 100,
      }),
    ).rejects.toThrow("falha");
  });

  it("baús e coleção são lidos só pelo aluno informado", async () => {
    const sb = montarQuadro({});
    await recompensasDoAluno({ supabase: sb.cliente, studentId: "a1", saldo: 100 });
    const eqs = sb.chamadas.filter(
      (c) => ["quest_baus", "quest_itens_aluno"].includes(c.tabela) && c.metodo === "eq",
    );
    expect(eqs.length).toBe(2);
    for (const e of eqs) expect(e.args).toEqual(["student_id", "a1"]);
  });
});

describe("abrirBau", () => {
  const pool = [
    { item_id: "i-bone", peso: 8, quest_itens: { ativo: true } },
    { item_id: "i-oculos", peso: 2, quest_itens: { ativo: true } },
    { item_id: "i-desligado", peso: 9, quest_itens: { ativo: false } },
  ];
  const fechado = { ...baus(1)[0] };
  const aberto = (itemId: string | null, consolo = 0) => ({
    ...fechado,
    aberto_em: "2026-12-04T15:00:00Z",
    item_id: itemId,
    gas_consolo: consolo,
  });

  /** `leituras`: o que cada leitura do baú (maybeSingle) devolve, em ordem. `rpcs`: o que a função de abertura devolve, em ordem. */
  function montar(o: {
    leituras: unknown[];
    rpcs: string[];
    donos?: unknown[];
    erroRpc?: unknown;
  }) {
    let leitura = 0;
    let chamada = 0;
    return fakeSupabase({
      quest_baus: () => ({ data: o.leituras[Math.min(leitura++, o.leituras.length - 1)] }),
      quest_bau_categorias: { data: bronze },
      quest_bau_itens: { data: pool },
      quest_itens_aluno: { data: o.donos ?? [] },
      quest_itens: { data: itens[0] },
      "rpc:abrir_bau": () =>
        o.erroRpc ? { error: o.erroRpc } : { data: o.rpcs[Math.min(chamada++, o.rpcs.length - 1)] },
    });
  }
  const abrir = (sb: ReturnType<typeof montar>, aleatorio = () => 0) =>
    abrirBau({ supabase: sb.cliente, studentId: "a1", bauId: "b1", aleatorio });

  it("sorteia no servidor entre os itens que o aluno ainda não tem e entrega pela função atômica", async () => {
    const sb = montar({ leituras: [fechado, aberto("i-bone")], rpcs: ["ok"] });
    const r = await abrir(sb);
    const rpc = sb.chamadas.filter((c) => c.tabela === "rpc:abrir_bau");
    expect(rpc).toHaveLength(1);
    expect(rpc[0]!.args[0]).toEqual({ _student: "a1", _bau: "b1", _item: "i-bone" });
    expect(r).toMatchObject({
      ok: true,
      jaAberto: false,
      categoria: "Baú de Bronze",
      item: { id: "i-bone", nome: "Boné Progressive" },
      gasConsolo: 0,
    });
  });

  it("nunca sorteia item desligado nem que o aluno já tem", async () => {
    const sb = montar({
      leituras: [fechado, aberto("i-oculos")],
      rpcs: ["ok"],
      donos: [{ item_id: "i-bone" }],
    });
    await abrir(sb, () => 0);
    expect(sb.chamadas.find((c) => c.tabela === "rpc:abrir_bau")!.args[0]).toMatchObject({
      _item: "i-oculos",
    });
  });

  it("clique repetido / resposta perdida: baú já aberto devolve a abertura anterior, sem sortear nem chamar a função", async () => {
    const sb = montar({ leituras: [aberto("i-bone")], rpcs: ["ok"] });
    const r = await abrir(sb);
    expect(sb.chamadas.some((c) => c.tabela === "rpc:abrir_bau")).toBe(false);
    expect(r).toMatchObject({ ok: true, jaAberto: true, item: { id: "i-bone" } });
  });

  it("corrida: a função diz 'ja_aberto' e o servidor devolve a abertura que venceu", async () => {
    const sb = montar({ leituras: [fechado, aberto("i-bone")], rpcs: ["ja_aberto"] });
    expect(await abrir(sb)).toMatchObject({ ok: true, jaAberto: true });
  });

  it("item levado por outro baú ao mesmo tempo: sorteia de novo e entrega", async () => {
    const sb = montar({ leituras: [fechado, aberto("i-oculos")], rpcs: ["item_repetido", "ok"] });
    const r = await abrir(sb);
    expect(sb.chamadas.filter((c) => c.tabela === "rpc:abrir_bau")).toHaveLength(2);
    expect(r).toMatchObject({ ok: true, jaAberto: false });
  });

  it("repete no máximo 4 vezes e depois desiste sem entregar nada", async () => {
    const sb = montar({ leituras: [fechado], rpcs: ["item_repetido"] });
    expect(await abrir(sb)).toEqual({ ok: false, motivo: "indisponivel" });
    expect(sb.chamadas.filter((c) => c.tabela === "rpc:abrir_bau")).toHaveLength(4);
  });

  it("aluno que já tem TODOS os itens do baú recebe o bônus de GÁS (item nulo)", async () => {
    const sb = montar({
      leituras: [fechado, aberto(null, 10)],
      rpcs: ["ok"],
      donos: [{ item_id: "i-bone" }, { item_id: "i-oculos" }],
    });
    const r = await abrir(sb);
    expect(sb.chamadas.find((c) => c.tabela === "rpc:abrir_bau")!.args[0]).toEqual({
      _student: "a1",
      _bau: "b1",
      _item: null,
    });
    expect(r).toMatchObject({ ok: true, item: null, gasConsolo: 10 });
  });

  it("baú inexistente ou de outro aluno: não encontrado, sem chamar a função", async () => {
    const sb = montar({ leituras: [null], rpcs: ["ok"] });
    expect(await abrir(sb)).toEqual({ ok: false, motivo: "nao_encontrado" });
    expect(sb.chamadas.some((c) => c.tabela === "rpc:abrir_bau")).toBe(false);
    const leitura = sb.chamadas.filter((c) => c.tabela === "quest_baus" && c.metodo === "eq");
    expect(leitura.map((c) => c.args)).toEqual([
      ["id", "b1"],
      ["student_id", "a1"],
    ]);
  });

  it("item inválido na função do banco: indisponível; erro do banco propaga", async () => {
    expect(await abrir(montar({ leituras: [fechado], rpcs: ["item_invalido"] }))).toEqual({
      ok: false,
      motivo: "indisponivel",
    });
    await expect(
      abrir(montar({ leituras: [fechado], rpcs: [], erroRpc: new Error("falha") })),
    ).rejects.toThrow("falha");
  });
});

describe("abrirBauDoUsuario (escopo)", () => {
  const montarEscopo = (donoDoBau: string) =>
    fakeSupabase({
      quest_baus: (m) =>
        m.includes("maybeSingle") ? { data: { ...baus(1)[0], student_id: donoDoBau } } : {},
      students: {
        data: [
          {
            id: "a1",
            full_name: "Ana",
            belt: "azul",
            degree: 1,
            created_at: "2025-01-01",
            birth_date: "1990-01-01",
          },
        ],
      },
      guardians: { data: [] },
      quest_bau_categorias: { data: bronze },
      quest_bau_itens: { data: [] },
      quest_itens_aluno: { data: [] },
      "rpc:abrir_bau": { data: "ja_aberto" },
    });

  it("baú de outro aluno (nem dependente): não encontrado, sem abrir nada", async () => {
    const sb = montarEscopo("outro");
    expect(await abrirBauDoUsuario({ supabase: sb.cliente, userId: "u1", bauId: "b1" })).toEqual({
      ok: false,
      motivo: "nao_encontrado",
    });
    expect(sb.chamadas.some((c) => c.tabela === "rpc:abrir_bau")).toBe(false);
  });

  it("baú do próprio aluno: segue para a abertura", async () => {
    const sb = montarEscopo("a1");
    await abrirBauDoUsuario({ supabase: sb.cliente, userId: "u1", bauId: "b1" });
    expect(
      sb.chamadas.some(
        (c) =>
          c.tabela === "rpc:abrir_bau" || (c.tabela === "quest_bau_itens" && c.metodo === "select"),
      ),
    ).toBe(true);
  });
});

describe("revelarBau", () => {
  it("marca a revelação pela função do banco, só do aluno informado", async () => {
    const sb = fakeSupabase({ "rpc:revelar_bau": { data: true } });
    expect(await revelarBau({ supabase: sb.cliente, studentId: "a1", bauId: "b1" })).toBe(true);
    expect(sb.chamadas[0]!.args[0]).toEqual({ _student: "a1", _bau: "b1" });
  });
});

describe("concederBauManual", () => {
  const montarManual = (o: { categoria?: unknown; aluno?: unknown }) =>
    fakeSupabase({
      quest_bau_categorias: { data: o.categoria === undefined ? especial : o.categoria },
      students: { data: o.aluno === undefined ? { id: "a1" } : o.aluno },
      quest_baus: {},
    });
  const conceder = (sb: ReturnType<typeof montarManual>) =>
    concederBauManual({
      supabase: sb.cliente,
      studentId: "a1",
      categoriaId: "c-especial",
      concedidoPor: "admin-1",
    });

  it("concede um baú manual e guarda quem concedeu", async () => {
    const sb = montarManual({});
    expect(await conceder(sb)).toEqual({ ok: true, categoria: "Baú Especial" });
    expect(gravou(sb.chamadas, "quest_baus", "insert")[0]!.args[0]).toEqual({
      student_id: "a1",
      categoria_id: "c-especial",
      origem: "manual",
      concedido_por: "admin-1",
    });
  });

  it("categoria inexistente, desativada ou aluno inexistente: recusa sem gravar", async () => {
    const a = montarManual({ categoria: null });
    expect(await conceder(a)).toEqual({ ok: false, motivo: "categoria_nao_encontrada" });
    const b = montarManual({ categoria: { ...especial, ativa: false } });
    expect(await conceder(b)).toEqual({ ok: false, motivo: "categoria_inativa" });
    const c = montarManual({ aluno: null });
    expect(await conceder(c)).toEqual({ ok: false, motivo: "aluno_nao_encontrado" });
    for (const sb of [a, b, c]) expect(gravou(sb.chamadas, "quest_baus", "insert")).toHaveLength(0);
  });
});
