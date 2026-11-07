import { afterEach, describe, expect, it, vi } from "vitest";
import { fakeSupabase, gravou, type Chamada } from "@/test/fake-supabase";
import { enfileirarAvisoAoAluno } from "./enfileirar.server";

afterEach(() => vi.restoreAllMocks());

const AGORA = new Date("2026-11-03T15:00:00Z"); // 12:00 BRT

const aluno = (sobre: Record<string, unknown> = {}) => ({
  id: "s1",
  full_name: "Ana Souza",
  phone: "(11) 99999-8888",
  email: "ana@exemplo.com",
  is_minor: false,
  guardian_students: [],
  ...sobre,
});
const MODELO = { body: "Olá {{nome}}! {{aluno}} no plano {{plano}}. {{portal}}" };

type Linha = Record<string, unknown>;
const linhas = (c: Chamada[]) => (gravou(c, "notificacoes", "upsert")[0]?.args[0] ?? []) as Linha[];

function rodar(
  estudante: unknown,
  extra: {
    modelo?: unknown;
    chargeId?: string;
    agora?: Date;
    variaveis?: Record<string, string>;
  } = {},
) {
  const f = fakeSupabase({
    students: { data: estudante },
    whatsapp_templates: { data: extra.modelo === undefined ? MODELO : extra.modelo },
    notificacoes: { data: [{ id: "n1" }, { id: "n2" }] },
  });
  const resultado = enfileirarAvisoAoAluno({
    supabase: f.cliente,
    studentId: "s1",
    tipo: "matricula_confirmada",
    evento: "e1",
    variaveis: extra.variaveis ?? { plano: "Mensal", portal: "https://app.exemplo.com" },
    chargeId: extra.chargeId,
    agora: extra.agora ?? AGORA,
  });
  return { ...f, resultado };
}

describe("enfileirarAvisoAoAluno", () => {
  it("adulto_gera_whatsapp_e_email_com_chave_texto_e_assunto", async () => {
    const { chamadas, resultado } = rodar(aluno());
    expect(await resultado).toEqual({ criados: 2 });
    const l = linhas(chamadas);
    expect(l.map((x) => x["chave"]).sort()).toEqual([
      "matricula_confirmada:e1:s1:email",
      "matricula_confirmada:e1:s1:whatsapp",
    ]);
    expect(l.find((x) => x["canal"] === "whatsapp")).toMatchObject({
      tipo: "matricula_confirmada",
      template_key: "matricula_confirmada",
      destinatario_tipo: "aluno",
      student_id: "s1",
      guardian_id: null,
      charge_id: null,
      destino: "5511999998888",
      status: "pendente",
      texto: "Olá Ana! Ana Souza no plano Mensal. https://app.exemplo.com",
      variaveis: {
        nome: "Ana",
        aluno: "Ana Souza",
        plano: "Mensal",
        portal: "https://app.exemplo.com",
      },
    });
    expect(l.find((x) => x["canal"] === "email")).toMatchObject({
      destino: "ana@exemplo.com",
      assunto: "Matrícula confirmada: bem-vindo(a) à Progressive",
    });
  });

  it("grava_com_upsert_que_ignora_duplicata_pela_chave", async () => {
    const { chamadas, resultado } = rodar(aluno());
    await resultado;
    expect(gravou(chamadas, "notificacoes", "upsert")[0]?.args[1]).toEqual({
      onConflict: "chave",
      ignoreDuplicates: true,
    });
  });

  it("menor_avisa_o_responsavel_com_contato_e_o_nome_e_o_do_responsavel", async () => {
    const menor = aluno({
      is_minor: true,
      guardian_students: [
        { guardians: { id: "g1", full_name: "Maria Souza", phone: "11988887777", email: null } },
        { guardians: { id: "g2", full_name: "Joao Souza", phone: null, email: null } },
      ],
    });
    const { chamadas, resultado } = rodar(menor);
    await resultado;
    const l = linhas(chamadas);
    expect(l.map((x) => x["chave"]).sort()).toEqual([
      "matricula_confirmada:e1:g1:email",
      "matricula_confirmada:e1:g1:whatsapp",
    ]);
    expect(l.find((x) => x["canal"] === "whatsapp")).toMatchObject({
      destinatario_tipo: "responsavel",
      guardian_id: "g1",
      student_id: "s1",
      texto: expect.stringContaining("Olá Maria! Ana Souza"),
    });
    // responsável só com telefone: o e-mail fica sem destino
    expect(l.find((x) => x["canal"] === "email")).toMatchObject({
      status: "sem_destino",
      destino: null,
    });
  });

  it("contato_invalido_vira_sem_destino_sem_enviar_lixo", async () => {
    const { chamadas, resultado } = rodar(aluno({ phone: "999-8888", email: "semarroba" }));
    await resultado;
    for (const x of linhas(chamadas))
      expect(x).toMatchObject({ status: "sem_destino", destino: null });
  });

  it("liga_a_cobranca_quando_informada_para_o_envio_reavaliar_se_ja_foi_paga", async () => {
    const { chamadas, resultado } = rodar(aluno(), { chargeId: "c9" });
    await resultado;
    for (const x of linhas(chamadas)) expect(x["charge_id"]).toBe("c9");
  });

  it("fora_da_janela_espera_a_abertura_e_expira_24h_depois", async () => {
    const { chamadas, resultado } = rodar(aluno(), { agora: new Date("2026-11-04T02:50:00Z") });
    await resultado;
    for (const x of linhas(chamadas)) {
      expect(x["enviar_apos"]).toBe("2026-11-04T11:00:00.000Z");
      expect(x["expira_em"]).toBe("2026-11-05T02:50:00.000Z");
    }
  });

  it("modelo_ausente_loga_e_nao_lanca", async () => {
    const erro = vi.spyOn(console, "error").mockImplementation(() => {});
    const { chamadas, resultado } = rodar(aluno(), { modelo: null });
    expect(await resultado).toEqual({ criados: 0 });
    expect(erro).toHaveBeenCalled();
    expect(gravou(chamadas, "notificacoes", "upsert")).toHaveLength(0);
  });

  it("aluno_inexistente_nao_gera_nada", async () => {
    const { chamadas, resultado } = rodar(null);
    expect(await resultado).toEqual({ criados: 0 });
    expect(gravou(chamadas, "notificacoes", "upsert")).toHaveLength(0);
  });
});
