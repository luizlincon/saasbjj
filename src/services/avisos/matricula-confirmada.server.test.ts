import { afterEach, describe, expect, it, vi } from "vitest";
import { fakeSupabase, gravou, type Chamada } from "@/test/fake-supabase";
import {
  avisarDonoDaMatricula,
  avisarMatriculaConfirmada,
  avisarMatriculaConfirmadaSemFalhar,
  reenviarBoasVindas,
} from "./matricula-confirmada.server";

afterEach(() => vi.restoreAllMocks());

const AGORA = new Date("2026-11-03T15:00:00Z");

interface Opcoes {
  cobranca?: unknown;
  outrasPagas?: Array<{ id: string }>;
  erroCobranca?: unknown;
  /** Notas da cobrança da matrícula (ex.: "Cadastro em massa ..."). */
  notas?: string | null;
}

function montar(o: Opcoes = {}) {
  return fakeSupabase({
    // 1ª consulta (a cobrança, maybeSingle) x 2ª (todas as cobranças da matrícula, uma lista)
    charges: (metodos) => {
      if (o.erroCobranca) return { error: o.erroCobranca };
      return metodos.includes("maybeSingle")
        ? { data: o.cobranca === undefined ? { student_id: "s1", enrollment_id: "e1", amount: 250 } : o.cobranca }
        : {
            data: [
              { id: "c1", status: "pago", origin: null, notes: o.notas ?? null },
              ...(o.outrasPagas ?? []).map((x) => ({ id: x.id, status: "pago", origin: null, notes: null })),
            ],
          };
    },
    enrollments: {
      data: {
        plan: { name: "Mensal" },
        plans: { name: "Mensal" },
        monthly_amount: 150,
        students: { full_name: "Ana Souza", phone: "(11) 99999-8888" },
        guardians: null,
      },
    },
    students: {
      data: {
        id: "s1",
        full_name: "Ana Souza",
        phone: "(11) 99999-8888",
        email: "ana@exemplo.com",
        is_minor: false,
        guardian_students: [],
      },
    },
    whatsapp_templates: {
      data: { body: "Olá {{nome}}! {{aluno}} no {{plano}}. Acesse {{portal}}" },
    },
    notificacoes: { data: [{ id: "n1" }, { id: "n2" }] },
  });
}

const linhas = (c: Chamada[]) =>
  (gravou(c, "notificacoes", "upsert")[0]?.args[0] ?? []) as Array<Record<string, unknown>>;

describe("avisarMatriculaConfirmada", () => {
  it("primeira_cobranca_paga_avisa_uma_vez_por_matricula", async () => {
    const f = montar();
    const r = await avisarMatriculaConfirmada(f.cliente, "c1", {
      portal: "https://app.exemplo.com",
      agora: AGORA,
    });
    expect(r).toEqual({ criados: 2 });
    const l = linhas(f.chamadas);
    expect(l.map((x) => x["chave"]).sort()).toEqual([
      "matricula_confirmada:e1:s1:email",
      "matricula_confirmada:e1:s1:whatsapp",
    ]);
    expect(l[0]?.["variaveis"]).toMatchObject({
      plano: "Mensal",
      portal: "https://app.exemplo.com",
    });
    expect(l[0]?.["charge_id"]).toBeNull();
  });

  it("sem_portal_configurado_usa_uma_expressao_que_ainda_faz_sentido_no_texto", async () => {
    const f = montar();
    await avisarMatriculaConfirmada(f.cliente, "c1", { portal: undefined, agora: AGORA });
    expect(String(linhas(f.chamadas)[0]?.["texto"])).toContain("Acesse o portal da academia");
  });

  it("cobranca_seguinte_nao_e_boas_vindas", async () => {
    const f = montar({ outrasPagas: [{ id: "c0" }] });
    expect(await avisarMatriculaConfirmada(f.cliente, "c2", { agora: AGORA })).toEqual({
      criados: 0,
    });
    expect(gravou(f.chamadas, "notificacoes", "upsert")).toHaveLength(0);
  });

  it("a_consulta_olha_as_cobrancas_da_mesma_matricula", async () => {
    const f = montar();
    await avisarMatriculaConfirmada(f.cliente, "c1", { agora: AGORA });
    expect(gravou(f.chamadas, "charges", "eq").map((c) => c.args)).toContainEqual(["enrollment_id", "e1"]);
  });

  it("cadastro_em_massa_nao_recebe_boas_vindas", async () => {
    const f = montar({ notas: "Cadastro em massa (sem taxa de matrícula)" });
    expect(await avisarMatriculaConfirmada(f.cliente, "c1", { agora: AGORA })).toEqual({ criados: 0 });
    expect(gravou(f.chamadas, "notificacoes", "upsert")).toHaveLength(0);
  });

  it.each([
    ["sem_cobranca", { cobranca: null }],
    ["sem_matricula", { cobranca: { student_id: "s1", enrollment_id: null } }],
    ["sem_aluno", { cobranca: { student_id: null, enrollment_id: "e1" } }],
  ])("%s_nao_avisa", async (_nome, opcoes) => {
    const f = montar(opcoes);
    expect(await avisarMatriculaConfirmada(f.cliente, "c1", { agora: AGORA })).toEqual({
      criados: 0,
    });
    expect(gravou(f.chamadas, "notificacoes", "upsert")).toHaveLength(0);
  });
});

describe("avisarMatriculaConfirmadaSemFalhar", () => {
  it("falha_ao_avisar_e_logada_e_nunca_lancada_para_nao_derrubar_a_ativacao", async () => {
    const erro = vi.spyOn(console, "error").mockImplementation(() => {});
    const f = montar({ erroCobranca: { message: "db fora" } });
    await expect(avisarMatriculaConfirmadaSemFalhar(f.cliente, "c1")).resolves.toBeUndefined();
    expect(erro).toHaveBeenCalled();
  });

  it("em_condicoes_normais_avisa", async () => {
    const f = montar();
    await avisarMatriculaConfirmadaSemFalhar(f.cliente, "c1");
    expect(gravou(f.chamadas, "notificacoes", "upsert")).toHaveLength(1);
  });
});

describe("avisarDonoDaMatricula", () => {
  it("avisa o dono uma vez, com aluno, plano, valor pago e o link da aba", async () => {
    const f = montar();
    const avisar = vi.fn(async () => {});
    expect(await avisarDonoDaMatricula(f.cliente, "c1", avisar, "https://www.progressivebjj.com.br/")).toBe(true);
    expect(avisar).toHaveBeenCalledTimes(1);
    const [texto, chave] = avisar.mock.calls[0] as unknown as [string, string];
    expect(chave).toBe("matricula:e1");
    expect(texto).toContain("Ana Souza");
    expect(texto).toContain("Plano: Mensal");
    expect(texto).toContain("pelo site");
    expect(texto).toContain("https://www.progressivebjj.com.br/matriculas-do-mes");
  });
  it("mensalidade seguinte e cadastro em massa não avisam o dono", async () => {
    const avisar = vi.fn(async () => {});
    expect(await avisarDonoDaMatricula(montar({ outrasPagas: [{ id: "c0" }] }).cliente, "c1", avisar, "x")).toBe(false);
    expect(await avisarDonoDaMatricula(montar({ notas: "Cadastro em massa" }).cliente, "c1", avisar, "x")).toBe(false);
    expect(avisar).not.toHaveBeenCalled();
  });
  it("falha ao avisar o dono não derruba a ativação", async () => {
    const erro = vi.spyOn(console, "error").mockImplementation(() => {});
    const f = montar();
    await expect(avisarMatriculaConfirmadaSemFalhar(f.cliente, "c1", async () => { throw new Error("whatsapp fora"); })).resolves.toBeUndefined();
    expect(erro).toHaveBeenCalled();
  });
});

describe("reenviarBoasVindas", () => {
  it("volta para a fila os avisos que falharam ou expiraram", async () => {
    const f = fakeSupabase({ notificacoes: (m) => (m.includes("update") ? { data: [{ id: "n1" }] } : { data: [] }) });
    expect(await reenviarBoasVindas(f.cliente, "s1", { agora: AGORA })).toEqual({ naFila: 1 });
    expect(gravou(f.chamadas, "notificacoes", "update")[0]!.args[0]).toMatchObject({ status: "pendente", tentativas: 0, erro: null });
    expect(gravou(f.chamadas, "notificacoes", "in")[0]!.args).toEqual(["status", ["falhou", "expirada"]]);
  });
  it("sem matrícula paga, recusa", async () => {
    const f = fakeSupabase({
      notificacoes: (m) => (m.includes("update") ? { data: [] } : { data: [] }),
      enrollments: { data: [{ id: "e1", charges: [{ status: "pendente" }] }] },
    });
    await expect(reenviarBoasVindas(f.cliente, "s1", { agora: AGORA })).rejects.toThrow(/ainda não tem matrícula paga/);
  });
});
