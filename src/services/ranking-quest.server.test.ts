import { describe, expect, it } from "vitest";
import { fakeSupabase, gravou } from "@/test/fake-supabase";
import {
  autorizarRankingKids,
  rankingDoQuest,
  TAMANHO_DO_RANKING_QUEST,
} from "./ranking-quest.server";

const AGORA = new Date("2026-12-10T15:00:00Z"); // quinta-feira, 12:00 em Brasília

const aluno = (id: string, nome: string, nasc: string) => ({
  id,
  full_name: nome,
  belt: "cinza",
  degree: 0,
  created_at: "2025-01-01",
  birth_date: nasc,
});
const k1 = aluno("k1", "Pedro Souza Lima", "2016-05-10");
const k2 = aluno("k2", "Ana Reis", "2015-02-01");
const k3 = aluno("k3", "Caio Prado", "2017-03-03");
const adulto = aluno("a9", "Marcos Adulto Silva", "1990-01-01");

/** Presenças desta semana (segunda 07 a quinta 10): k1 treinou 3x (40 pontos), k2 1x (10), o adulto 3x. */
const presencas = [
  ...["2026-12-07", "2026-12-08", "2026-12-09"].map((d) => ({ student_id: "k1", attended_on: d })),
  { student_id: "k2", attended_on: "2026-12-08" },
  ...["2026-12-07", "2026-12-08", "2026-12-09"].map((d) => ({ student_id: "a9", attended_on: d })),
];

function montar(o: {
  quem: ReturnType<typeof aluno>;
  propria?: Record<string, unknown>;
  participantes?: unknown[];
  responsavel?: boolean;
  presencasDoAluno?: unknown[];
}) {
  return fakeSupabase({
    students: (m) =>
      m.includes("maybeSingle")
        ? {
            data: {
              status: "ativo",
              ranking_visivel: false,
              ranking_responsavel_ok: false,
              ...o.propria,
            },
          }
        : m.includes("range")
          ? { data: o.participantes ?? [k1, k2, adulto] }
          : { data: [o.quem] },
    guardians: { data: o.responsavel ? [{ id: "g1" }] : [] },
    guardian_students: { data: o.responsavel ? [{ student_id: o.quem.id }] : [] },
    attendance: (m) =>
      m.includes("in") ? { data: presencas } : { data: o.presencasDoAluno ?? [] },
  });
}
const rodar = (
  sb: ReturnType<typeof montar>,
  studentId: string,
  periodo: "semana" | "mes" | "temporada" = "semana",
) => rankingDoQuest({ supabase: sb.cliente, userId: "u1", studentId, periodo, agora: AGORA });

describe("rankingDoQuest: Kids", () => {
  it("lista só crianças (o adulto fica de fora), com nome abreviado, pontos e liga, e marca quem está olhando", async () => {
    const sb = montar({ quem: k1, propria: { ranking_responsavel_ok: true } });
    const r = await rodar(sb, "k1");
    expect(r.categoria).toBe("kids");
    expect(r.itens.map((i) => i.nome)).toEqual(["Pedro L.", "Ana R."]);
    expect(r.itens[0]).toMatchObject({ posicao: 1, pontos: 40, aulas: 3, eu: true });
    expect(r.itens[1]).toMatchObject({ posicao: 2, pontos: 10, eu: false });
    expect(r.totalDeParticipantes).toBe(2);
    expect(r.de).toBe("2026-12-07");
    expect(r.ate).toBe("2026-12-10");
    expect(r.eu).toMatchObject({
      participa: true,
      posicao: 1,
      posicaoSeria: null,
      pontos: 40,
      faltam: null,
    });
  });

  it("nunca devolve id, foto nem nome completo", async () => {
    const r = await rodar(montar({ quem: k1, propria: { ranking_responsavel_ok: true } }), "k1");
    const texto = JSON.stringify(r);
    expect(texto).not.toContain("Souza");
    expect(texto).not.toContain("Reis");
    // Nenhum id de aluno (o "id" que aparece é o da liga, como "torre") e nada de foto.
    expect(texto).not.toMatch(/student|foto|photo/i);
    expect(texto).not.toContain('"k1"');
    expect(texto).not.toContain('"k2"');
    expect(texto).not.toContain("a9");
  });

  it("a liga acompanha a escala do período (semana vale um quarto do mês)", async () => {
    const r = await rodar(
      montar({ quem: k1, propria: { ranking_responsavel_ok: true } }),
      "k1",
      "semana",
    );
    // 40 pontos na semana: cavalo começa em 10, bispo em 25, torre em 40
    expect(r.itens[0]!.liga.id).toBe("torre");
    const m = await rodar(
      montar({ quem: k1, propria: { ranking_responsavel_ok: true } }),
      "k1",
      "mes",
    );
    expect(m.itens[0]!.liga.id).toBe("cavalo"); // 40 pontos no mês
  });

  it("criança SEM autorização do responsável não aparece na lista, mas a família vê onde ela ficaria", async () => {
    const sb = montar({
      quem: k3,
      propria: { ranking_responsavel_ok: false },
      presencasDoAluno: [{ attended_on: "2026-12-08" }, { attended_on: "2026-12-09" }],
    });
    const r = await rodar(sb, "k3");
    expect(r.itens.some((i) => i.eu)).toBe(false);
    expect(r.itens.map((i) => i.nome)).not.toContain("Caio P.");
    expect(r.eu).toMatchObject({
      participa: false,
      posicao: null,
      pontos: 20,
      aulas: 2,
      posicaoSeria: 2,
    });
    expect(r.autorizado).toBe(false);
  });

  it("a lista de Kids filtra pela autorização do RESPONSÁVEL; a dos adultos, pela do próprio aluno", async () => {
    const kids = montar({ quem: k1, propria: { ranking_responsavel_ok: true } });
    await rodar(kids, "k1");
    const filtroKids = kids.chamadas.filter(
      (c) =>
        c.tabela === "students" && c.metodo === "eq" && String(c.args[0]).startsWith("ranking"),
    );
    expect(filtroKids.map((c) => c.args)).toEqual([["ranking_responsavel_ok", true]]);

    const adultos = montar({
      quem: adulto,
      propria: { ranking_visivel: true },
      participantes: [adulto],
    });
    await rodar(adultos, "a9");
    const filtroAdultos = adultos.chamadas.filter(
      (c) =>
        c.tabela === "students" && c.metodo === "eq" && String(c.args[0]).startsWith("ranking"),
    );
    expect(filtroAdultos.map((c) => c.args)).toEqual([["ranking_visivel", true]]);
  });

  it("limita a lista pública a 10 posições", async () => {
    const muitos = Array.from({ length: 15 }, (_, i) =>
      aluno(`k${100 + i}`, `Criança Número${i}`, "2016-01-01"),
    );
    const pres = muitos.map((m, i) => ({
      student_id: m.id,
      attended_on: i % 2 ? "2026-12-08" : "2026-12-09",
    }));
    const sb = fakeSupabase({
      students: (m) =>
        m.includes("maybeSingle")
          ? { data: { status: "ativo", ranking_responsavel_ok: true } }
          : m.includes("range")
            ? { data: muitos }
            : { data: [muitos[0]] },
      guardians: { data: [] },
      guardian_students: { data: [] },
      attendance: { data: pres },
    });
    const r = await rankingDoQuest({
      supabase: sb.cliente,
      userId: "u1",
      studentId: muitos[0]!.id,
      periodo: "semana",
      agora: AGORA,
    });
    expect(TAMANHO_DO_RANKING_QUEST).toBe(10);
    expect(r.itens).toHaveLength(10);
    expect(r.totalDeParticipantes).toBe(15);
  });
});

describe("rankingDoQuest: adultos e escopo", () => {
  it("adulto vê só a lista de adultos (a criança não aparece)", async () => {
    const r = await rodar(montar({ quem: adulto, propria: { ranking_visivel: true } }), "a9");
    expect(r.categoria).toBe("adultos");
    expect(r.itens.map((i) => i.nome)).toEqual(["Marcos S."]);
    expect(r.autorizado).toBeNull();
    expect(r.podeAutorizar).toBe(false);
  });

  it("aluno que não é do usuário nem dependente: erro, sem calcular nada", async () => {
    const sb = montar({ quem: k1 });
    await expect(rodar(sb, "outro-aluno")).rejects.toThrow("Aluno não encontrado");
    expect(sb.chamadas.some((c) => c.tabela === "attendance")).toBe(false);
  });

  it("só o RESPONSÁVEL pode autorizar; o login da própria criança não", async () => {
    const resp = await rodar(
      montar({ quem: k1, responsavel: true, propria: { ranking_responsavel_ok: true } }),
      "k1",
    );
    expect(resp.podeAutorizar).toBe(true);
    const propria = await rodar(
      montar({ quem: k1, responsavel: false, propria: { ranking_responsavel_ok: true } }),
      "k1",
    );
    expect(propria.podeAutorizar).toBe(false);
  });

  it("erro do banco não vira ranking falso: propaga", async () => {
    const sb = fakeSupabase({ students: { error: new Error("falha") }, guardians: { data: [] } });
    await expect(rodar(sb as never, "k1")).rejects.toThrow("falha");
  });
});

describe("autorizarRankingKids", () => {
  const montarAut = (o: { aluno?: Record<string, unknown> | null; responsavel?: boolean }) =>
    fakeSupabase({
      students: (m) =>
        m.includes("maybeSingle")
          ? {
              data: o.aluno === undefined ? { birth_date: "2016-05-10", status: "ativo" } : o.aluno,
            }
          : {},
      guardians: { data: o.responsavel === false ? [] : [{ id: "g1" }] },
      guardian_students: { data: o.responsavel === false ? [] : [{ student_id: "k1" }] },
    });
  const autorizar = (sb: ReturnType<typeof montarAut>, autorizado: boolean) =>
    autorizarRankingKids({
      supabase: sb.cliente,
      userId: "resp-1",
      studentId: "k1",
      autorizado,
      agora: AGORA,
    });

  it("o responsável liga: grava quem autorizou e quando", async () => {
    const sb = montarAut({});
    expect(await autorizar(sb, true)).toEqual({ autorizado: true });
    expect(gravou(sb.chamadas, "students", "update")[0]!.args[0]).toEqual({
      ranking_responsavel_ok: true,
      ranking_responsavel_por: "resp-1",
      ranking_responsavel_em: AGORA.toISOString(),
    });
  });

  it("o responsável desliga: fica registrado, e criança sem matrícula ativa ainda pode ser desligada", async () => {
    const sb = montarAut({ aluno: { birth_date: "2016-05-10", status: "suspenso" } });
    expect(await autorizar(sb, false)).toEqual({ autorizado: false });
    expect(gravou(sb.chamadas, "students", "update")[0]!.args[0]).toMatchObject({
      ranking_responsavel_ok: false,
      ranking_responsavel_por: "resp-1",
    });
  });

  it("quem não é responsável (inclusive a própria criança) não consegue, e nada é gravado", async () => {
    const sb = montarAut({ responsavel: false });
    await expect(autorizar(sb, true)).rejects.toThrow("Só o responsável");
    expect(gravou(sb.chamadas, "students", "update")).toHaveLength(0);
  });

  it("adulto não passa por aqui; aluno inexistente e matrícula inativa (para ligar) também são recusados", async () => {
    const a = montarAut({ aluno: { birth_date: "1990-01-01", status: "ativo" } });
    await expect(autorizar(a, true)).rejects.toThrow("menos de 16 anos");
    const b = montarAut({ aluno: null });
    await expect(autorizar(b, true)).rejects.toThrow("Aluno não encontrado");
    const c = montarAut({ aluno: { birth_date: "2016-05-10", status: "suspenso" } });
    await expect(autorizar(c, true)).rejects.toThrow("matrícula ativa");
    for (const sb of [a, b, c]) expect(gravou(sb.chamadas, "students", "update")).toHaveLength(0);
  });
});
