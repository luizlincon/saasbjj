import { describe, expect, it } from "vitest";
import { fakeSupabase } from "@/test/fake-supabase";
import { recompensasDoAluno } from "./quest-baus.server";
import { desequiparSlotDoUsuario, equiparItemDoUsuario } from "./quest-visual.server";

const aluno = {
  id: "a1",
  full_name: "Ana",
  belt: "azul",
  degree: 1,
  created_at: "2025-01-01",
  birth_date: "1990-01-01",
};

function montar(
  rpcs: {
    equipar?: { data?: unknown; error?: unknown };
    desequipar?: { data?: unknown; error?: unknown };
  } = {},
) {
  return fakeSupabase({
    students: { data: [aluno] },
    guardians: { data: [] },
    "rpc:equipar_item": rpcs.equipar ?? { data: "ok" },
    "rpc:desequipar_slot": rpcs.desequipar ?? { data: true },
  });
}

describe("equiparItemDoUsuario", () => {
  it("equipa pelo banco, só do aluno informado (o tipo vem do item, não do navegador)", async () => {
    const sb = montar();
    expect(
      await equiparItemDoUsuario({
        supabase: sb.cliente,
        userId: "u1",
        studentId: "a1",
        itemId: "i1",
      }),
    ).toEqual({ ok: true });
    const rpc = sb.chamadas.filter((c) => c.tabela === "rpc:equipar_item");
    expect(rpc).toHaveLength(1);
    expect(rpc[0]!.args[0]).toEqual({ _student: "a1", _item: "i1" });
  });

  it("aluno que não é do usuário nem dependente: não encontrado, sem chamar o banco", async () => {
    const sb = montar();
    expect(
      await equiparItemDoUsuario({
        supabase: sb.cliente,
        userId: "u1",
        studentId: "outro",
        itemId: "i1",
      }),
    ).toEqual({ ok: false, motivo: "nao_encontrado" });
    expect(sb.chamadas.some((c) => c.tabela === "rpc:equipar_item")).toBe(false);
  });

  it("item que o aluno não tem ou que não existe: recusado pelo banco", async () => {
    expect(
      await equiparItemDoUsuario({
        supabase: montar({ equipar: { data: "nao_possui" } }).cliente,
        userId: "u1",
        studentId: "a1",
        itemId: "i1",
      }),
    ).toEqual({ ok: false, motivo: "nao_possui" });
    expect(
      await equiparItemDoUsuario({
        supabase: montar({ equipar: { data: "item_invalido" } }).cliente,
        userId: "u1",
        studentId: "a1",
        itemId: "i1",
      }),
    ).toEqual({ ok: false, motivo: "item_invalido" });
  });

  it("erro do banco não vira sucesso: propaga", async () => {
    const sb = montar({ equipar: { error: new Error("falha") } });
    await expect(
      equiparItemDoUsuario({ supabase: sb.cliente, userId: "u1", studentId: "a1", itemId: "i1" }),
    ).rejects.toThrow("falha");
  });
});

describe("desequiparSlotDoUsuario", () => {
  it("tira a peça do tipo, só do aluno informado", async () => {
    const sb = montar();
    expect(
      await desequiparSlotDoUsuario({
        supabase: sb.cliente,
        userId: "u1",
        studentId: "a1",
        slot: "chapeu",
      }),
    ).toEqual({ ok: true });
    expect(sb.chamadas.find((c) => c.tabela === "rpc:desequipar_slot")!.args[0]).toEqual({
      _student: "a1",
      _slot: "chapeu",
    });
  });

  it("aluno de outra pessoa ou tipo desconhecido: recusa sem chamar o banco", async () => {
    const a = montar();
    expect(
      await desequiparSlotDoUsuario({
        supabase: a.cliente,
        userId: "u1",
        studentId: "outro",
        slot: "chapeu",
      }),
    ).toEqual({ ok: false, motivo: "nao_encontrado" });
    const b = montar();
    expect(
      await desequiparSlotDoUsuario({
        supabase: b.cliente,
        userId: "u1",
        studentId: "a1",
        slot: "inexistente" as never,
      }),
    ).toEqual({ ok: false, motivo: "item_invalido" });
    for (const sb of [a, b])
      expect(sb.chamadas.some((c) => c.tabela === "rpc:desequipar_slot")).toBe(false);
  });
});

describe("recompensasDoAluno: o que está equipado", () => {
  const categorias = [
    {
      id: "c1",
      codigo: "bronze",
      nome: "Baú de Bronze",
      raridade: "bronze",
      intervalo_gas: 100,
      max_guardados: 5,
      gas_consolo: 10,
      ativa: true,
      ordem: 10,
    },
  ];
  const item = (id: string, slot: string, extra: Record<string, unknown> = {}) => ({
    id,
    codigo: `cod-${id}`,
    nome: id,
    slot,
    raridade: "bronze",
    icone: "crown",
    imagem: null,
    camada_imagem: null,
    ativo: true,
    ordem: 10,
    ...extra,
  });
  const itens = [
    item("i-bone", "chapeu", { camada_imagem: "https://exemplo.com/bone.png" }),
    item("i-oculos", "oculos"),
    item("i-broche", "broche"),
  ];

  function quadro(equipados: unknown, extra: { donos?: unknown[]; erroEquipados?: unknown } = {}) {
    return fakeSupabase({
      quest_bau_categorias: { data: categorias },
      quest_itens: { data: itens },
      quest_baus: { data: [] },
      quest_itens_aluno: {
        data: extra.donos ?? [
          { item_id: "i-bone", obtido_em: "2026-12-02T10:00:00Z", bau_id: null },
          { item_id: "i-oculos", obtido_em: "2026-12-03T10:00:00Z", bau_id: null },
        ],
      },
      quest_itens_equipados: extra.erroEquipados
        ? { error: extra.erroEquipados }
        : { data: equipados },
    });
  }

  it("devolve o que o aluno equipou, com o código e a camada de cada item", async () => {
    const r = await recompensasDoAluno({
      supabase: quadro([
        { slot: "chapeu", item_id: "i-bone" },
        { slot: "oculos", item_id: "i-oculos" },
      ]).cliente,
      studentId: "a1",
      saldo: 0,
    });
    expect(r!.equipados).toEqual({ chapeu: "i-bone", oculos: "i-oculos" });
    expect(r!.podePersonalizar).toBe(true);
    expect(r!.colecao.find((i) => i.id === "i-bone")).toMatchObject({
      codigo: "cod-i-bone",
      camada: "https://exemplo.com/bone.png",
    });
  });

  it("ignora equipado que o aluno não tem ou de tipo trocado (nunca se veste o que não se tem)", async () => {
    const r = await recompensasDoAluno({
      supabase: quadro([
        { slot: "broche", item_id: "i-broche" },
        { slot: "oculos", item_id: "i-bone" },
        { slot: "chapeu", item_id: "nao-existe" },
      ]).cliente,
      studentId: "a1",
      saldo: 0,
    });
    expect(r!.equipados).toEqual({});
  });

  it("camada insegura (javascript:, data:) é descartada", async () => {
    const sb = fakeSupabase({
      quest_bau_categorias: { data: categorias },
      quest_itens: { data: [item("i-x", "chapeu", { camada_imagem: "javascript:alert(1)" })] },
      quest_baus: { data: [] },
      quest_itens_aluno: { data: [] },
      quest_itens_equipados: { data: [] },
    });
    const r = await recompensasDoAluno({ supabase: sb.cliente, studentId: "a1", saldo: 0 });
    expect(r!.colecao[0]!.camada).toBeNull();
  });

  it("sem a migration da personalização: segue sem acessórios e esconde o Personalizar", async () => {
    const r = await recompensasDoAluno({
      supabase: quadro(null, { erroEquipados: { code: "PGRST205" } }).cliente,
      studentId: "a1",
      saldo: 0,
    });
    expect(r!.equipados).toEqual({});
    expect(r!.podePersonalizar).toBe(false);
  });

  it("outro erro do banco propaga; a leitura é só do aluno informado", async () => {
    await expect(
      recompensasDoAluno({
        supabase: quadro(null, { erroEquipados: new Error("falha") }).cliente,
        studentId: "a1",
        saldo: 0,
      }),
    ).rejects.toThrow("falha");
    const sb = quadro([]);
    await recompensasDoAluno({ supabase: sb.cliente, studentId: "a1", saldo: 0 });
    const eq = sb.chamadas.filter((c) => c.tabela === "quest_itens_equipados" && c.metodo === "eq");
    expect(eq.map((c) => c.args)).toEqual([["student_id", "a1"]]);
  });
});
