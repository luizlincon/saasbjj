import { describe, expect, it } from "vitest";
import { fakeSupabase } from "@/test/fake-supabase";
import { ajustarGas, AJUSTE_MAXIMO, MENSAGEM_DO_AJUSTE } from "./quest-admin.server";

const rodar = (
  sb: ReturnType<typeof fakeSupabase>,
  extra: Partial<Parameters<typeof ajustarGas>[0]> = {},
) =>
  ajustarGas({
    supabase: sb.cliente,
    ator: "admin-1",
    studentId: "a1",
    quantidade: 50,
    motivo: "Presença esquecida no sábado",
    ...extra,
  });
const rpcs = (sb: ReturnType<typeof fakeSupabase>) =>
  sb.chamadas.filter((c) => c.tabela === "rpc:ajustar_gas");

describe("ajustarGas", () => {
  it("ajusta pelo banco, com quem fez, a quantidade e o motivo (limpo de espaços)", async () => {
    const sb = fakeSupabase({ students: { data: { id: "s1" } }, "rpc:ajustar_gas": { data: "ok" } });
    expect(await rodar(sb, { motivo: "  Presença esquecida no sábado  " })).toEqual({ ok: true });
    expect(rpcs(sb)).toHaveLength(1);
    expect(rpcs(sb)[0]!.args[0]).toEqual({
      _student: "a1",
      _quantidade: 50,
      _motivo: "Presença esquecida no sábado",
      _ator: "admin-1",
    });
  });

  it("aceita ajuste negativo (correção para baixo)", async () => {
    const sb = fakeSupabase({ students: { data: { id: "s1" } }, "rpc:ajustar_gas": { data: "ok" } });
    expect(await rodar(sb, { quantidade: -30 })).toEqual({ ok: true });
    expect(rpcs(sb)[0]!.args[0]).toMatchObject({ _quantidade: -30 });
  });

  it("aluno de outra academia (fora da consulta escopada) não chega à função do banco", async () => {
    const sb = fakeSupabase({ students: { data: null }, "rpc:ajustar_gas": { data: "ok" } });
    expect(await rodar(sb, { quantidade: 10 })).toEqual({ ok: false, motivo: "aluno_nao_encontrado" });
    expect(rpcs(sb)).toHaveLength(0);
  });

  it("os limites exatos (±1000) passam", async () => {
    const sb = fakeSupabase({ students: { data: { id: "s1" } }, "rpc:ajustar_gas": { data: "ok" } });
    expect(await rodar(sb, { quantidade: AJUSTE_MAXIMO })).toEqual({ ok: true });
    expect(await rodar(sb, { quantidade: -AJUSTE_MAXIMO })).toEqual({ ok: true });
  });

  it("quantidade zero, fracionada, NaN ou acima do limite: recusada ANTES de chamar o banco", async () => {
    for (const q of [0, 1.5, Number.NaN, 1001, -1001]) {
      const sb = fakeSupabase({ students: { data: { id: "s1" } }, "rpc:ajustar_gas": { data: "ok" } });
      expect(await rodar(sb, { quantidade: q })).toEqual({
        ok: false,
        motivo: "quantidade_invalida",
      });
      expect(rpcs(sb)).toHaveLength(0);
    }
  });

  it("motivo curto ou só espaços: recusado ANTES de chamar o banco", async () => {
    for (const m of ["", "    ", "abc", "  ab  "]) {
      const sb = fakeSupabase({ students: { data: { id: "s1" } }, "rpc:ajustar_gas": { data: "ok" } });
      expect(await rodar(sb, { motivo: m })).toEqual({ ok: false, motivo: "motivo_curto" });
      expect(rpcs(sb)).toHaveLength(0);
    }
  });

  it("motivo muito longo é cortado em 200 letras", async () => {
    const sb = fakeSupabase({ students: { data: { id: "s1" } }, "rpc:ajustar_gas": { data: "ok" } });
    await rodar(sb, { motivo: "x".repeat(500) });
    expect(
      String(rpcs(sb)[0]!.args[0] && (rpcs(sb)[0]!.args[0] as { _motivo: string })._motivo).length,
    ).toBe(200);
  });

  it("recusas do banco (saldo negativo, aluno inexistente) voltam como recusa, sem erro", async () => {
    expect(
      await rodar(fakeSupabase({ students: { data: { id: "s1" } }, "rpc:ajustar_gas": { data: "saldo_insuficiente" } }), {
        quantidade: -999,
      }),
    ).toEqual({ ok: false, motivo: "saldo_insuficiente" });
    expect(
      await rodar(fakeSupabase({ students: { data: { id: "s1" } }, "rpc:ajustar_gas": { data: "aluno_nao_encontrado" } })),
    ).toEqual({ ok: false, motivo: "aluno_nao_encontrado" });
  });

  it("erro do banco e resposta desconhecida NÃO viram sucesso: propagam", async () => {
    await expect(
      rodar(fakeSupabase({ students: { data: { id: "s1" } }, "rpc:ajustar_gas": { error: new Error("falha") } })),
    ).rejects.toThrow("falha");
    await expect(rodar(fakeSupabase({ students: { data: { id: "s1" } }, "rpc:ajustar_gas": { data: "quem-sabe" } }))).rejects.toThrow(
      "inesperada",
    );
  });

  it("todas as recusas têm texto em português para a tela", () => {
    expect(Object.keys(MENSAGEM_DO_AJUSTE).sort()).toEqual([
      "aluno_nao_encontrado",
      "motivo_curto",
      "quantidade_invalida",
      "saldo_insuficiente",
    ]);
    expect(MENSAGEM_DO_AJUSTE.motivo_curto).toContain("auditoria");
  });
});
