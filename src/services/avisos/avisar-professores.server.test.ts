import { afterEach, describe, expect, it, vi } from "vitest";
import { fakeSupabase, gravou, type Chamada } from "@/test/fake-supabase";
import { avisarProfessoresPendencia } from "./avisar-professores.server";

afterEach(() => vi.restoreAllMocks());

const AGORA = new Date("2026-11-03T22:30:00Z"); // 19:30 BRT
const MODELO = {
  key: "aviso_professor_atraso",
  body: "{{aluno}} chegou na turma {{turma}} com pendência financeira. Oriente-o a falar com a recepção.",
};

const professor = (sobre: Record<string, unknown> = {}) => ({
  id: "t1",
  phone: "(11) 97777-6666",
  user_id: "u1",
  ...sobre,
});
const turma = (teachers: unknown) => ({
  name: "Adulto 19h",
  teacher_id: teachers ? "t1" : null,
  teachers,
});

type Linha = Record<string, unknown>;
const linhas = (chamadas: Chamada[]) =>
  (gravou(chamadas, "notificacoes", "upsert")[0]?.args[0] ?? []) as Linha[];

function rodar(
  classes: unknown,
  extra: { turmaId?: string | null; agora?: Date; modelo?: unknown } = {},
) {
  const f = fakeSupabase({
    students: { data: { full_name: "Ana Souza" } },
    classes: { data: classes },
    whatsapp_templates: { data: extra.modelo === undefined ? MODELO : extra.modelo },
    notificacoes: { data: [{ id: "n1" }, { id: "n2" }] },
  });
  const resultado = avisarProfessoresPendencia({
    supabase: f.cliente,
    studentId: "s1",
    turmaId: extra.turmaId === undefined ? "c1" : extra.turmaId,
    agora: extra.agora ?? AGORA,
  });
  return { ...f, resultado };
}

describe("avisarProfessoresPendencia", () => {
  it("professor_com_telefone_e_usuario_recebe_painel_e_whatsapp", async () => {
    const { chamadas, resultado } = rodar(turma(professor()));
    expect(await resultado).toEqual({ criados: 2 });
    const l = linhas(chamadas);
    expect(l.map((x) => x["chave"]).sort()).toEqual([
      "prof_atraso:s1:2026-11-03:painel:t1",
      "prof_atraso:s1:2026-11-03:whatsapp:t1",
    ]);
    expect(l.find((x) => x["canal"] === "painel")).toMatchObject({
      tipo: "aviso_professor_atraso",
      destinatario_tipo: "professor",
      teacher_id: "t1",
      student_id: "s1",
      destino: null,
      status: "pendente",
    });
    expect(l.find((x) => x["canal"] === "whatsapp")).toMatchObject({
      destinatario_tipo: "professor",
      teacher_id: "t1",
      destino: "5511977776666",
      status: "pendente",
      template_key: "aviso_professor_atraso",
    });
  });

  it("texto_traz_aluno_e_turma_e_nunca_valores", async () => {
    const { chamadas, resultado } = rodar(turma(professor()));
    await resultado;
    for (const l of linhas(chamadas)) {
      expect(l["texto"]).toBe(
        "Ana Souza chegou na turma Adulto 19h com pendência financeira. Oriente-o a falar com a recepção.",
      );
      expect(String(l["texto"])).not.toMatch(/R\$|\d+,\d{2}|reais/i);
      expect(l["variaveis"]).toEqual({ aluno: "Ana Souza", turma: "Adulto 19h" });
    }
  });

  it("professor_sem_telefone_valido_recebe_so_o_painel", async () => {
    const { chamadas, resultado } = rodar(turma(professor({ phone: "999-8888" })));
    await resultado;
    expect(linhas(chamadas).map((x) => x["canal"])).toEqual(["painel"]);
  });

  it("professor_sem_usuario_tem_o_painel_encaminhado_a_administracao_mas_mantem_o_whatsapp", async () => {
    const { chamadas, resultado } = rodar(turma(professor({ user_id: null })));
    await resultado;
    const l = linhas(chamadas);
    expect(l.find((x) => x["canal"] === "painel")).toMatchObject({
      chave: "prof_atraso:s1:2026-11-03:painel:admin",
      destinatario_tipo: "admin",
      teacher_id: null,
    });
    expect(l.find((x) => x["canal"] === "whatsapp")).toMatchObject({ teacher_id: "t1" });
  });

  it("turma_sem_professor_vai_so_para_a_administracao", async () => {
    const { chamadas, resultado } = rodar(turma(null));
    await resultado;
    const l = linhas(chamadas);
    expect(l).toHaveLength(1);
    expect(l[0]).toMatchObject({ canal: "painel", destinatario_tipo: "admin", teacher_id: null });
  });

  it("sem_turma_identificada_avisa_a_administracao_sem_consultar_classes", async () => {
    const { chamadas, resultado } = rodar(null, { turmaId: null });
    await resultado;
    expect(chamadas.filter((c) => c.tabela === "classes")).toHaveLength(0);
    const l = linhas(chamadas);
    expect(l[0]).toMatchObject({ canal: "painel", destinatario_tipo: "admin" });
    expect(String(l[0]?.["texto"])).toContain("(turma não identificada)");
  });

  it("repetir_no_mesmo_dia_gera_as_mesmas_chaves_e_o_banco_ignora_a_duplicata", async () => {
    const a = rodar(turma(professor()));
    await a.resultado;
    const b = rodar(turma(professor()), { agora: new Date(AGORA.getTime() + 3600_000) });
    await b.resultado;
    expect(linhas(b.chamadas).map((x) => x["chave"])).toEqual(
      linhas(a.chamadas).map((x) => x["chave"]),
    );
    expect(gravou(a.chamadas, "notificacoes", "upsert")[0]?.args[1]).toEqual({
      onConflict: "chave",
      ignoreDuplicates: true,
    });
  });

  it("a_data_da_chave_e_a_de_brasilia_na_virada_do_dia", async () => {
    // 02:50Z de 04/11 = 23:50 BRT de 03/11
    const { chamadas, resultado } = rodar(turma(professor()), {
      agora: new Date("2026-11-04T02:50:00Z"),
    });
    await resultado;
    for (const l of linhas(chamadas)) expect(String(l["chave"])).toContain(":2026-11-03:");
  });

  it("whatsapp_fora_da_janela_espera_a_abertura_e_painel_nao_espera", async () => {
    const { chamadas, resultado } = rodar(turma(professor()), {
      agora: new Date("2026-11-04T02:50:00Z"),
    });
    await resultado;
    const l = linhas(chamadas);
    expect(l.find((x) => x["canal"] === "whatsapp")?.["enviar_apos"]).toBe(
      "2026-11-04T11:00:00.000Z",
    );
    expect(l.find((x) => x["canal"] === "painel")?.["enviar_apos"]).toBe(
      "2026-11-04T02:50:00.000Z",
    );
  });

  it("expira_24h_depois", async () => {
    const { chamadas, resultado } = rodar(turma(professor()));
    await resultado;
    for (const l of linhas(chamadas)) {
      expect(l["expira_em"]).toBe(new Date(AGORA.getTime() + 24 * 3600_000).toISOString());
    }
  });

  it("modelo_ausente_loga_e_nao_lanca", async () => {
    const erro = vi.spyOn(console, "error").mockImplementation(() => {});
    const { chamadas, resultado } = rodar(turma(professor()), { modelo: null });
    expect(await resultado).toEqual({ criados: 0 });
    expect(erro).toHaveBeenCalled();
    expect(gravou(chamadas, "notificacoes", "upsert")).toHaveLength(0);
  });
});
