import { describe, expect, it, vi } from "vitest";
import { fakeSupabase } from "@/test/fake-supabase";
import { questDoUsuario } from "./checkmat-quest.server";

const AGORA = new Date("2026-12-10T15:00:00Z");
const kid = {
  id: "k1",
  full_name: "Pedro Souza",
  belt: "cinza",
  degree: 2,
  created_at: "2025-01-01",
  birth_date: "2016-05-10",
};

function montar(extra: Record<string, unknown> = {}, atrasoMs?: number) {
  return fakeSupabase(
    {
      students: (m: string[]) =>
        m.includes("maybeSingle")
          ? { data: { status: "ativo", ranking_responsavel_ok: true } }
          : { data: [kid] },
      guardians: { data: [] },
      user_roles: { data: [{ role: "student" }] },
      attendance: { data: [{ attended_on: "2026-12-08" }, { attended_on: "2026-12-09" }] },
      gas_extrato: {
        data: [
          {
            seq: 1,
            ocorreu_em: "2026-12-08",
            origem: "presenca",
            descricao: "p",
            quantidade: 10,
            saldo_apos: 10,
            class_id: null,
          },
        ],
      },
      graduations: { data: [] },
      enrollments: { data: null },
      ...extra,
    } as never,
    atrasoMs ? { atrasoMs } : {},
  );
}

describe("tela do aluno: desempenho e isolamento de falhas", () => {
  it("as leituras independentes (ranking, meta, desafio, graduação, medalhas, extrato e baús) rodam EM PARALELO", async () => {
    const sb = montar({}, 8);
    await questDoUsuario({ supabase: sb.cliente, userId: "u1", agora: AGORA });
    // Em fila o pico era 3 consultas ao mesmo tempo; em paralelo passa de 6.
    expect(sb.maxEmVoo()).toBeGreaterThanOrEqual(6);
  });

  it("o resultado é o mesmo de sempre (nada muda para o aluno)", async () => {
    const r = await questDoUsuario({ supabase: montar().cliente, userId: "u1", agora: AGORA });
    expect(r.alunos[0]).toMatchObject({
      studentId: "k1",
      tipo: "kids",
      gas: 10,
      presencas: 2,
      presencasNoMes: 2,
      faixa: "cinza",
      grau: 2,
    });
    expect(r.alunos[0]!.graduacao).not.toBeNull();
    expect(r.alunos[0]!.evolucao.presencasNoMes).toBe(2);
  });

  it("uma leitura que falha derruba só o seu cartão: graduação e medalhas viram null e o resto continua", async () => {
    const erro = vi.spyOn(console, "error").mockImplementation(() => {});
    const sb = montar({
      graduations: { error: new Error("falha graduação") },
      quest_medalhas: { error: new Error("falha medalhas") },
    });
    const r = await questDoUsuario({ supabase: sb.cliente, userId: "u1", agora: AGORA });
    expect(r.alunos[0]!.graduacao).toBeNull();
    expect(r.alunos[0]!.medalhas).toBeNull();
    expect(r.alunos[0]).toMatchObject({ gas: 10, presencas: 2 });
    expect(r.alunos[0]!.evolucao.presencasNoMes).toBe(2);
    expect(erro).toHaveBeenCalled();
    erro.mockRestore();
  });

  it("o extrato é essencial: se ele falhar (erro de verdade), a tela inteira falha em vez de mostrar saldo falso", async () => {
    const sb = montar({ gas_extrato: { error: new Error("falha extrato") } });
    await expect(
      questDoUsuario({ supabase: sb.cliente, userId: "u1", agora: AGORA }),
    ).rejects.toThrow("falha extrato");
  });

  it("falha do extrato não deixa erro solto (a leitura dos baús, que depende dele, é tratada)", async () => {
    const naoTratados: unknown[] = [];
    const ouvinte = (e: unknown) => naoTratados.push(e);
    process.on("unhandledRejection", ouvinte);
    const sb = montar({ gas_extrato: { error: new Error("falha extrato") } });
    await expect(
      questDoUsuario({ supabase: sb.cliente, userId: "u1", agora: AGORA }),
    ).rejects.toThrow("falha extrato");
    await new Promise((r) => setTimeout(r, 20));
    process.off("unhandledRejection", ouvinte);
    expect(naoTratados).toEqual([]);
  });
});
