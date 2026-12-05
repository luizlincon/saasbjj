import { describe, expect, it, vi } from "vitest";
import { fakeSupabase } from "@/test/fake-supabase";
import { acompanharAluno, buscarAlunosDaEquipe } from "./acompanhar-aluno.server";

const AGORA = new Date("2026-12-10T15:00:00Z"); // quinta, 12:00 em Brasília
const aluno = {
  id: "a1",
  full_name: "Ana Lima",
  belt: "azul",
  degree: 1,
  birth_date: "1990-03-02",
  created_at: "2025-01-01T12:00:00Z",
  status: "ativo",
};

function montar(
  o: {
    aluno?: unknown;
    extrato?: unknown[] | { error: unknown };
    medalhas?: unknown;
    baus?: unknown;
  } = {},
) {
  return fakeSupabase({
    students: { data: o.aluno === undefined ? aluno : o.aluno },
    attendance: {
      data: [
        { attended_on: "2026-12-09" },
        { attended_on: "2026-12-08" },
        { attended_on: "2026-11-24" },
      ],
    },
    gas_extrato:
      Array.isArray(o.extrato) || o.extrato === undefined
        ? { data: o.extrato ?? [{ saldo_apos: 130 }] }
        : o.extrato,
    quest_metas: { data: { treinos_por_mes: 8 } },
    graduations: { data: [{ belt: "azul", degree: 1, graduated_on: "2026-08-10" }] },
    enrollments: { data: null },
    quest_conquistas: (o.medalhas as never) ?? {
      data: [
        {
          conquistada_em: "2026-12-02T10:00:00Z",
          origem: "automatica",
          quest_medalhas: { nome: "Primeira Conquista" },
        },
      ],
      count: 3,
    },
    quest_baus: (o.baus as never) ?? {
      data: [
        {
          aberto_em: "2026-12-05T10:00:00Z",
          quest_bau_categorias: { nome: "Baú de Bronze" },
          quest_itens: { nome: "Boné Progressive" },
        },
      ],
      count: 2,
    },
  });
}
const rodar = (sb: ReturnType<typeof montar>) =>
  acompanharAluno({ supabase: sb.cliente, studentId: "a1", agora: AGORA });

describe("acompanharAluno: leitura pura", () => {
  it("monta o resumo do aluno para a equipe", async () => {
    const r = await rodar(montar());
    expect(r).toMatchObject({
      studentId: "a1",
      nome: "Ana Lima",
      tipo: "adulto",
      faixa: "azul",
      grau: 1,
      status: "ativo",
      presencas: 3,
      gas: 130,
    });
    expect(r!.nivel.nivel).toBe(2);
    expect(r!.evolucao).toMatchObject({ mes: "2026-12", presencasNoMes: 2, meta: 8 });
    expect(r!.graduacao!.ciclo).toMatchObject({
      inicioISO: "2026-08-10",
      fimISO: "2026-12-10",
      cicloCompleto: true,
    });
    expect(r!.medalhas).toEqual([
      { nome: "Primeira Conquista", em: "2026-12-02", origem: "automatica" },
    ]);
    expect(r!.totalDeMedalhas).toBe(3);
    expect(r!.baus).toEqual({
      abertos: [{ data: "2026-12-05", categoria: "Baú de Bronze", item: "Boné Progressive" }],
      fechados: 2,
    });
  });

  it("NUNCA escreve: nenhum insert, update, upsert, delete nem chamada de função do banco", async () => {
    const sb = montar();
    await rodar(sb);
    const escritas = sb.chamadas.filter((c) =>
      ["insert", "update", "upsert", "delete", "rpc"].includes(c.metodo),
    );
    expect(escritas).toEqual([]);
  });

  it("não devolve valores financeiros nem dados que a equipe não precisa", async () => {
    const texto = JSON.stringify(await rodar(montar()));
    expect(texto).not.toMatch(/amount|valor|cpf|phone|telefone|email|asaas|charge|pagamento/i);
  });

  it("aluno que não existe: null", async () => {
    expect(await rodar(montar({ aluno: null }))).toBeNull();
  });

  it("sem extrato de GÁS, usa a conta pelas presenças; sem tabelas novas, segue com listas vazias", async () => {
    const r = await rodar(
      montar({
        extrato: [],
        medalhas: { error: { code: "PGRST205" } },
        baus: { error: { code: "PGRST205" } },
      }),
    );
    expect(r!.gas).toBe(30);
    expect(r!.medalhas).toEqual([]);
    expect(r!.totalDeMedalhas).toBe(0);
    expect(r!.baus).toEqual({ abertos: [], fechados: 0 });
  });

  it("extrato de GÁS ausente (migration pendente): usa a conta pelas presenças com o GÁS configurado", async () => {
    const sb = montar({ extrato: { error: { code: "PGRST205" } } });
    const r = await acompanharAluno({
      supabase: sb.cliente,
      studentId: "a1",
      agora: AGORA,
      gasPorPresenca: 15,
    });
    expect(r!.gas).toBe(45);
  });

  it("erro do banco não vira dado falso: propaga", async () => {
    await expect(rodar(montar({ medalhas: { error: new Error("falha") } }))).rejects.toThrow(
      "falha",
    );
  });

  it("a duração do ciclo configurada vale também no painel da equipe", async () => {
    const sb = montar();
    const r = await acompanharAluno({
      supabase: sb.cliente,
      studentId: "a1",
      agora: AGORA,
      mesesPorCiclo: 6,
    });
    expect(r!.graduacao!.ciclo).toMatchObject({
      mesesPorCiclo: 6,
      fimISO: "2027-02-10",
      cicloCompleto: false,
    });
  });

  it("falha só na graduação não derruba o resumo", async () => {
    const erro = vi.spyOn(console, "error").mockImplementation(() => {});
    const sb = fakeSupabase({
      students: { data: aluno },
      attendance: { data: [] },
      gas_extrato: { data: [] },
      quest_metas: { data: null },
      graduations: { error: new Error("falha") },
      enrollments: { data: null },
      quest_conquistas: { data: [], count: 0 },
      quest_baus: { data: [], count: 0 },
    });
    const r = await rodar(sb as never);
    expect(r!.graduacao).toBeNull();
    expect(r!.nome).toBe("Ana Lima");
    erro.mockRestore();
  });
});

describe("buscarAlunosDaEquipe", () => {
  const linhas = [{ id: "a1", full_name: "Ana Lima", belt: "azul", degree: 1 }];

  it("busca por nome e devolve só o necessário", async () => {
    const sb = fakeSupabase({ students: { data: linhas } });
    expect(await buscarAlunosDaEquipe(sb.cliente, "ana")).toEqual([
      { id: "a1", nome: "Ana Lima", faixa: "azul", grau: 1 },
    ]);
    expect(sb.chamadas.find((c) => c.metodo === "ilike")!.args).toEqual(["full_name", "%ana%"]);
    expect(sb.chamadas.find((c) => c.metodo === "limit")!.args).toEqual([15]);
  });

  it("menos de 2 letras: lista vazia e nem consulta o banco", async () => {
    const sb = fakeSupabase({ students: { data: linhas } });
    expect(await buscarAlunosDaEquipe(sb.cliente, "a")).toEqual([]);
    expect(await buscarAlunosDaEquipe(sb.cliente, "  ")).toEqual([]);
    expect(sb.chamadas).toHaveLength(0);
  });

  it("tira os caracteres que têm sentido no filtro do banco", async () => {
    const sb = fakeSupabase({ students: { data: linhas } });
    await buscarAlunosDaEquipe(sb.cliente, "an%a,(li)*");
    expect(sb.chamadas.find((c) => c.metodo === "ilike")!.args[1]).toBe("%an a  li%");
  });

  it("erro do banco propaga", async () => {
    await expect(
      buscarAlunosDaEquipe(
        fakeSupabase({ students: { error: new Error("falha") } }).cliente,
        "ana",
      ),
    ).rejects.toThrow("falha");
  });
});
