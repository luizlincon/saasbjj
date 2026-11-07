import { afterEach, describe, expect, it, vi } from "vitest";
import { fakeSupabase, gravou, type Chamada } from "@/test/fake-supabase";
import {
  avisarMatriculaConfirmada,
  avisarMatriculaConfirmadaSemFalhar,
} from "./matricula-confirmada.server";

afterEach(() => vi.restoreAllMocks());

const AGORA = new Date("2026-11-03T15:00:00Z");

interface Opcoes {
  cobranca?: unknown;
  outrasPagas?: unknown[];
  erroCobranca?: unknown;
}

function montar(o: Opcoes = {}) {
  return fakeSupabase({
    // 1ª consulta (cobrança, maybeSingle) x 2ª (outras pagas da matrícula, tem `neq`)
    charges: (metodos) => {
      if (o.erroCobranca) return { error: o.erroCobranca };
      return metodos.includes("neq")
        ? { data: o.outrasPagas ?? [] }
        : {
            data: o.cobranca === undefined ? { student_id: "s1", enrollment_id: "e1" } : o.cobranca,
          };
    },
    enrollments: { data: { plan: { name: "Mensal" } } },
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

  it("a_consulta_ignora_a_propria_cobranca_e_so_conta_as_pagas_da_mesma_matricula", async () => {
    const f = montar();
    await avisarMatriculaConfirmada(f.cliente, "c1", { agora: AGORA });
    expect(gravou(f.chamadas, "charges", "neq")[0]?.args).toEqual(["id", "c1"]);
    expect(gravou(f.chamadas, "charges", "eq").map((c) => c.args)).toContainEqual([
      "enrollment_id",
      "e1",
    ]);
    expect(gravou(f.chamadas, "charges", "eq").map((c) => c.args)).toContainEqual([
      "status",
      "pago",
    ]);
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
