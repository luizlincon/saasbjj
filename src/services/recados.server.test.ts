import { afterEach, describe, expect, it, vi } from "vitest";
import { fakeSupabase, gravou, type RespostaTabela } from "@/test/fake-supabase";
import {
  criarRecadoAdmin,
  desativarRecadoAdmin,
  listarRecadosPendentes,
  marcarRecadoLido,
} from "./recados.server";

afterEach(() => vi.restoreAllMocks());

const AGORA = new Date("2026-11-10T15:00:00Z");

const linha = (sobre: Record<string, unknown> = {}) => ({
  id: "r1",
  titulo: "Aviso",
  mensagem: "Linha 1\nLinha 2",
  escopo: "todos",
  inicio: "2026-11-10T00:00:00Z",
  fim: "2026-11-20T00:00:00Z",
  uma_vez: false,
  ativo: true,
  ...sobre,
});

function montar(respostas: Record<string, RespostaTabela>) {
  return fakeSupabase({
    students: { data: [] },
    guardians: { data: [] },
    guardian_students: { data: [] },
    recados: { data: [] },
    recado_alunos: { data: [] },
    recado_leituras: { data: [] },
    ...respostas,
  });
}

const listar = (f: ReturnType<typeof montar>) =>
  listarRecadosPendentes({ supabase: f.cliente, userId: "u1", agora: AGORA });

describe("listarRecadosPendentes", () => {
  it("recado para todos aparece para qualquer usuário, no formato público", async () => {
    const f = montar({ recados: { data: [linha()] } });
    expect(await listar(f)).toEqual([
      { id: "r1", titulo: "Aviso", mensagem: "Linha 1\nLinha 2", umaVez: false },
    ]);
  });

  it("não consulta alvos quando nenhum recado é de alunos", async () => {
    const f = montar({ recados: { data: [linha()] } });
    await listar(f);
    expect(f.chamadas.some((c) => c.tabela === "recado_alunos")).toBe(false);
  });

  it("busca só recados ativos e vigentes no banco, com o instante recebido", async () => {
    const f = montar({ recados: { data: [linha()] } });
    await listar(f);
    const args = gravou(f.chamadas, "recados", "eq").map((c) => c.args);
    expect(args).toContainEqual(["ativo", true]);
    expect(gravou(f.chamadas, "recados", "lte")[0]?.args).toEqual(["inicio", AGORA.toISOString()]);
    expect(gravou(f.chamadas, "recados", "gt")[0]?.args).toEqual(["fim", AGORA.toISOString()]);
  });

  it("descobre o aluno pelo user_id do usuário e mostra o recado dele", async () => {
    const f = montar({
      students: { data: [{ id: "s1" }] },
      recados: { data: [linha({ escopo: "alunos" })] },
      recado_alunos: { data: [{ recado_id: "r1", student_id: "s1" }] },
    });
    expect((await listar(f)).map((r) => r.id)).toEqual(["r1"]);
    expect(gravou(f.chamadas, "students", "eq")[0]?.args).toEqual(["user_id", "u1"]);
  });

  it("responsável vê o recado do filho (guardians.user_id -> guardian_students)", async () => {
    const f = montar({
      guardians: { data: [{ id: "g1" }] },
      guardian_students: { data: [{ student_id: "filho" }] },
      recados: { data: [linha({ escopo: "alunos" })] },
      recado_alunos: { data: [{ recado_id: "r1", student_id: "filho" }] },
    });
    expect((await listar(f)).map((r) => r.id)).toEqual(["r1"]);
    expect(gravou(f.chamadas, "guardians", "eq")[0]?.args).toEqual(["user_id", "u1"]);
    expect(gravou(f.chamadas, "guardian_students", "in")[0]?.args).toEqual(["guardian_id", ["g1"]]);
  });

  it("quem não é alvo nunca recebe o texto de recado alheio", async () => {
    const f = montar({
      students: { data: [{ id: "s2" }] },
      recados: { data: [linha({ escopo: "alunos", titulo: "Segredo", mensagem: "Só do s1" })] },
      recado_alunos: { data: [{ recado_id: "r1", student_id: "s1" }] },
    });
    const r = await listar(f);
    expect(r).toEqual([]);
    expect(JSON.stringify(r)).not.toContain("Segredo");
  });

  it("usuário sem aluno nem filho não vê recado de alunos e nem consulta alvos", async () => {
    const f = montar({ recados: { data: [linha({ escopo: "alunos" })] } });
    expect(await listar(f)).toEqual([]);
    expect(f.chamadas.some((c) => c.tabela === "recado_alunos")).toBe(false);
  });

  it("restringe a consulta de alvos aos alunos do usuário", async () => {
    const f = montar({
      students: { data: [{ id: "s1" }] },
      recados: { data: [linha({ escopo: "alunos" })] },
      recado_alunos: { data: [{ recado_id: "r1", student_id: "s1" }] },
    });
    await listar(f);
    const ins = gravou(f.chamadas, "recado_alunos", "in").map((c) => c.args);
    expect(ins).toContainEqual(["student_id", ["s1"]]);
    expect(ins).toContainEqual(["recado_id", ["r1"]]);
  });

  it("leitura esconde o recado de uma única vez, mas não o recorrente", async () => {
    const f = montar({
      recados: {
        data: [linha({ id: "uma", uma_vez: true }), linha({ id: "sempre", uma_vez: false })],
      },
      recado_leituras: { data: [{ recado_id: "uma" }, { recado_id: "sempre" }] },
    });
    expect((await listar(f)).map((r) => r.id)).toEqual(["sempre"]);
    expect(gravou(f.chamadas, "recado_leituras", "eq")[0]?.args).toEqual(["user_id", "u1"]);
  });

  it("ordena do mais recente para o mais antigo", async () => {
    const f = montar({
      recados: {
        data: [
          linha({ id: "velho", inicio: "2026-11-01T00:00:00Z" }),
          linha({ id: "novo", inicio: "2026-11-09T00:00:00Z" }),
        ],
      },
    });
    expect((await listar(f)).map((r) => r.id)).toEqual(["novo", "velho"]);
  });

  it("consulta os alvos em lotes de ids (250 recados -> 3 consultas de no máximo 100)", async () => {
    const recados = Array.from({ length: 250 }, (_, i) => linha({ id: `r${i}`, escopo: "alunos" }));
    const f = montar({
      students: { data: [{ id: "s1" }] },
      recados: { data: recados },
      recado_alunos: { data: [] },
    });
    await listar(f);
    const lotes = gravou(f.chamadas, "recado_alunos", "in")
      .filter((c) => c.args[0] === "recado_id")
      .map((c) => (c.args[1] as string[]).length);
    expect(lotes).toEqual([100, 100, 50]);
  });

  it("pagina além do limite de 1000 linhas do PostgREST", async () => {
    let chamada = 0;
    const f = montar({
      recados: () => {
        chamada += 1;
        return chamada === 1
          ? { data: Array.from({ length: 1000 }, (_, i) => linha({ id: `a${i}` })) }
          : { data: [linha({ id: "ultimo" })] };
      },
    });
    const r = await listar(f);
    expect(r).toHaveLength(1001);
    const faixas = gravou(f.chamadas, "recados", "range").map((c) => c.args);
    expect(faixas).toEqual([
      [0, 999],
      [1000, 1999],
    ]);
  });

  it("erro do banco propaga (quem chama decide engolir)", async () => {
    const f = montar({ recados: { error: new Error("boom") } });
    await expect(listar(f)).rejects.toThrow("boom");
  });
});

describe("marcarRecadoLido", () => {
  const marcar = (f: ReturnType<typeof montar>, recadoId = "r1") =>
    marcarRecadoLido({ supabase: f.cliente, userId: "u1", recadoId, agora: AGORA });

  it("grava a leitura de forma idempotente quando o recado se aplica", async () => {
    const f = montar({ recados: { data: [linha()] } });
    await marcar(f);
    const up = gravou(f.chamadas, "recado_leituras", "upsert");
    expect(up).toHaveLength(1);
    expect(up[0]?.args[0]).toEqual({ recado_id: "r1", user_id: "u1" });
    expect(up[0]?.args[1]).toEqual({ onConflict: "recado_id,user_id", ignoreDuplicates: true });
  });

  it("o user_id gravado é o do contexto, nunca outro", async () => {
    const f = montar({ recados: { data: [linha()] } });
    await marcarRecadoLido({ supabase: f.cliente, userId: "dono", recadoId: "r1", agora: AGORA });
    const gravado = gravou(f.chamadas, "recado_leituras", "upsert")[0]?.args[0] as {
      user_id: string;
    };
    expect(gravado.user_id).toBe("dono");
  });

  it("ignora, sem erro, recado que não se aplica ao usuário", async () => {
    const f = montar({
      students: { data: [{ id: "s2" }] },
      recados: { data: [linha({ escopo: "alunos" })] },
      recado_alunos: { data: [{ recado_id: "r1", student_id: "s1" }] },
    });
    await expect(marcar(f)).resolves.toBeUndefined();
    expect(gravou(f.chamadas, "recado_leituras", "upsert")).toHaveLength(0);
  });

  it("ignora recado inexistente ou de outro id", async () => {
    const f = montar({ recados: { data: [linha({ id: "outro" })] } });
    await expect(marcar(f, "r1")).resolves.toBeUndefined();
    expect(gravou(f.chamadas, "recado_leituras", "upsert")).toHaveLength(0);
  });

  it("propaga erro de gravação", async () => {
    const f = montar({
      recados: { data: [linha()] },
      recado_leituras: (metodos) =>
        metodos.includes("upsert") ? { error: new Error("falhou") } : { data: [] },
    });
    await expect(marcar(f)).rejects.toThrow("falhou");
  });
});

describe("criarRecadoAdmin", () => {
  const ID1 = "11111111-1111-4111-8111-111111111111";
  const ID2 = "22222222-2222-4222-8222-222222222222";
  const entrada = {
    titulo: "Reunião",
    mensagem: "Sábado",
    inicio: "2026-11-10T10:00:00.000Z",
    fim: "2026-11-17T10:00:00.000Z",
    escopo: "todos" as const,
    umaVez: true,
    studentIds: [] as string[],
  };

  const respostaRecados = (metodos: string[]) =>
    metodos.includes("insert") ? { data: { id: "novo" } } : {};

  it("grava o recado para todos com o autor e sem alvos", async () => {
    const f = montar({ recados: respostaRecados });
    const r = await criarRecadoAdmin({ supabase: f.cliente, userId: "adm", entrada });
    expect(r).toEqual({ id: "novo" });
    expect(gravou(f.chamadas, "recados", "insert")[0]?.args[0]).toEqual({
      titulo: "Reunião",
      mensagem: "Sábado",
      escopo: "todos",
      inicio: entrada.inicio,
      fim: entrada.fim,
      uma_vez: true,
      ativo: true,
      created_by: "adm",
    });
    expect(gravou(f.chamadas, "recado_alunos", "insert")).toHaveLength(0);
  });

  it("grava os alvos do escopo alunos", async () => {
    const f = montar({ recados: respostaRecados });
    await criarRecadoAdmin({
      supabase: f.cliente,
      userId: "adm",
      entrada: { ...entrada, escopo: "alunos", studentIds: [ID1, ID2] },
    });
    expect(gravou(f.chamadas, "recado_alunos", "insert")[0]?.args[0]).toEqual([
      { recado_id: "novo", student_id: ID1 },
      { recado_id: "novo", student_id: ID2 },
    ]);
  });

  it("desfaz o recado se os alvos falharem", async () => {
    const f = montar({
      recados: respostaRecados,
      recado_alunos: { error: new Error("fk") },
    });
    await expect(
      criarRecadoAdmin({
        supabase: f.cliente,
        userId: "adm",
        entrada: { ...entrada, escopo: "alunos", studentIds: [ID1] },
      }),
    ).rejects.toThrow("fk");
    expect(gravou(f.chamadas, "recados", "delete")).toHaveLength(1);
    expect(gravou(f.chamadas, "recados", "eq").map((c) => c.args)).toContainEqual(["id", "novo"]);
  });

  it("não tenta desfazer nada se o recado nem foi criado", async () => {
    const f = montar({ recados: { error: new Error("rls") } });
    await expect(criarRecadoAdmin({ supabase: f.cliente, userId: "adm", entrada })).rejects.toThrow(
      "rls",
    );
    expect(gravou(f.chamadas, "recados", "delete")).toHaveLength(0);
  });
});

describe("desativarRecadoAdmin", () => {
  it("marca ativo = false só do recado pedido", async () => {
    const f = montar({});
    await desativarRecadoAdmin({ supabase: f.cliente, recadoId: "r9" });
    expect(gravou(f.chamadas, "recados", "update")[0]?.args[0]).toEqual({ ativo: false });
    expect(gravou(f.chamadas, "recados", "eq")[0]?.args).toEqual(["id", "r9"]);
  });

  it("propaga erro", async () => {
    const f = montar({ recados: { error: new Error("x") } });
    await expect(desativarRecadoAdmin({ supabase: f.cliente, recadoId: "r9" })).rejects.toThrow(
      "x",
    );
  });
});
