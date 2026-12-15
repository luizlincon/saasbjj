import { afterEach, describe, expect, it, vi } from "vitest";
import { fakeSupabase, gravou } from "@/test/fake-supabase";
import { gerarAvisos, gerarAvisosDaCobranca, resolverDestinatarios } from "./gerar.server";

afterEach(() => vi.restoreAllMocks());

const AGORA = new Date("2026-11-03T15:00:00Z"); // 12:00 em Brasília, terça

const cobranca = (sobre: Record<string, unknown> = {}) => ({
  id: "c1",
  due_date: "2026-11-04",
  status: "pendente",
  invoice_url: "https://asaas.test/i/1",
  enrollments: { status: "ativa", plan: { name: "Mensal" } },
  students: {
    id: "s1",
    full_name: "Ana Souza",
    phone: "(11) 99999-8888",
    email: "ana@exemplo.com",
    is_minor: false,
    status: "ativo",
    guardian_students: [],
  },
  ...sobre,
});

const modelos = [
  {
    key: "lembrete_vespera",
    body: "Olá {{nome}}, {{aluno}} {{plano}} {{data_vencimento}} {{link_regularizacao}}",
  },
  { key: "vencimento", body: "Hoje {{nome}} {{link_regularizacao}}" },
  { key: "atraso", body: "Atraso {{dias_atraso}} {{nome}} {{link_regularizacao}}" },
];

type Linha = Record<string, unknown>;
const linhasGravadas = (chamadas: Parameters<typeof gravou>[0]) =>
  (gravou(chamadas, "notificacoes", "upsert")[0]?.args[0] ?? []) as Linha[];

function rodar(cobrancas: unknown[], extra: { agora?: Date; chargeId?: string } = {}) {
  const f = fakeSupabase({
    charges: { data: cobrancas },
    whatsapp_templates: { data: modelos },
    notificacoes: { data: [{ id: "n1" }, { id: "n2" }] },
  });
  const resultado = gerarAvisos({
    supabase: f.cliente,
    agora: extra.agora ?? AGORA,
    chargeId: extra.chargeId,
  });
  return { ...f, resultado };
}

describe("gerarAvisos: cadastro novo que ainda não pagou a primeira cobrança", () => {
  const cadastro = (sobre: Record<string, unknown> = {}) =>
    cobranca({
      enrollments: { status: "pendente", plan: { name: "Competidor 3x" } },
      students: { ...cobranca().students, status: "inativo" },
      ...sobre,
    });

  it("vence_hoje_gera_o_aviso_de_vencimento_para_o_whatsapp", async () => {
    const { chamadas, resultado } = rodar([cadastro({ due_date: "2026-11-03" })]);
    await resultado;
    const linhas = linhasGravadas(chamadas);
    expect(linhas.map((l) => `${l["tipo"]}|${l["canal"]}|${l["status"]}`)).toEqual(["vencimento|whatsapp|pendente", "vencimento|email|pendente"]);
    expect(linhas[0]?.["destino"]).toBe("5511999998888");
  });

  it("vencida_ontem_gera_atraso_mas_abandonada_ha_mais_de_14_dias_nao_gera", async () => {
    const a = rodar([cadastro({ due_date: "2026-11-02" })]);
    await a.resultado;
    expect(linhasGravadas(a.chamadas).map((l) => `${l["tipo"]}|${l["canal"]}`)).toEqual(["atraso|whatsapp", "atraso|email"]);
    const b = rodar([cadastro({ due_date: "2026-10-01" })]);
    await b.resultado;
    expect(linhasGravadas(b.chamadas)).toEqual([]);
  });

  it("aluno_cancelado_com_matricula_pendente_nao_recebe", async () => {
    const { chamadas, resultado } = rodar([cadastro({ due_date: "2026-11-03", students: { ...cobranca().students, status: "cancelado" } })]);
    await resultado;
    expect(linhasGravadas(chamadas)).toEqual([]);
  });
});

describe("gerarAvisos: cobrança de R$ 0,00 (cortesia do cupom de meses pagos)", () => {
  it("a consulta das cobranças só traz valor maior que zero", async () => {
    const { chamadas, resultado } = rodar([cobranca()]);
    await resultado;
    const filtros = chamadas.filter((c) => c.tabela === "charges" && c.metodo === "gt").map((c) => c.args);
    expect(filtros).toContainEqual(["amount", 0]);
  });
});

describe("resolverDestinatarios", () => {
  const aluno = { id: "s1", nome: "Ana", isMinor: false, telefone: "11999998888", email: null };
  const respA = { id: "gA", nome: "Mae", telefone: "11988887777", email: null };
  const respB = { id: "gB", nome: "Pai", telefone: null, email: null };

  it("maior_de_idade_recebe_ele_mesmo", () => {
    expect(resolverDestinatarios(aluno, [respA])).toEqual([
      {
        tipo: "aluno",
        studentId: "s1",
        guardianId: null,
        nome: "Ana",
        telefone: "11999998888",
        email: null,
      },
    ]);
  });

  it("menor_recebe_so_os_responsaveis_com_contato", () => {
    const r = resolverDestinatarios({ ...aluno, isMinor: true }, [respA, respB]);
    expect(r.map((d) => d.guardianId)).toEqual(["gA"]);
    expect(r[0]?.tipo).toBe("responsavel");
  });

  it("menor_sem_responsavel_com_contato_cai_no_aluno", () => {
    const r = resolverDestinatarios({ ...aluno, isMinor: true }, [respB]);
    expect(r.map((d) => d.tipo)).toEqual(["aluno"]);
  });

  it("contato_invalido_nao_conta_como_contato", () => {
    const r = resolverDestinatarios({ ...aluno, isMinor: true }, [
      { ...respA, telefone: "999-8888" },
    ]);
    expect(r.map((d) => d.tipo)).toEqual(["aluno"]);
  });
});

describe("gerarAvisos", () => {
  it("vence_amanha_gera_uma_linha_por_canal_com_chave_texto_e_assunto", async () => {
    const { chamadas, resultado } = rodar([cobranca()]);
    await resultado;
    const linhas = linhasGravadas(chamadas);
    // WhatsApp de cobrança só no dia do vencimento: a véspera sai apenas por e-mail.
    expect(linhas.map((l) => l["chave"])).toEqual(["lembrete_vespera:c1:0:s1:email"]);
    const mail = linhas.find((l) => l["canal"] === "email")!;
    expect(mail).toMatchObject({
      tipo: "lembrete_vespera",
      destinatario_tipo: "aluno",
      student_id: "s1",
      charge_id: "c1",
      template_key: "lembrete_vespera",
      texto: "Olá Ana, Ana Souza Mensal 04/11/2026 https://asaas.test/i/1",
      destino: "ana@exemplo.com",
      assunto: "Sua mensalidade vence amanhã",
    });
  });

  it("grava_com_upsert_que_ignora_duplicata_pela_chave", async () => {
    const { chamadas, resultado } = rodar([cobranca()]);
    await resultado;
    expect(gravou(chamadas, "notificacoes", "upsert")[0]?.args[1]).toEqual({
      onConflict: "chave",
      ignoreDuplicates: true,
    });
  });

  it("criados_conta_so_as_linhas_que_o_banco_inseriu", async () => {
    const { resultado } = rodar([cobranca()]);
    expect(await resultado).toEqual({ criados: 2 }); // o fake devolve 2 linhas inseridas, qualquer que seja o lote
  });

  it("telefone_invalido_vira_sem_destino_e_o_email_segue", async () => {
    const aluno = { ...cobranca().students, phone: "(11) 9999" };
    const { chamadas, resultado } = rodar([cobranca({ students: aluno, due_date: "2026-11-03" })]);
    await resultado;
    const linhas = linhasGravadas(chamadas);
    expect(linhas.find((l) => l["canal"] === "whatsapp")).toMatchObject({
      status: "sem_destino",
      destino: null,
    });
    expect(linhas.find((l) => l["canal"] === "email")).toMatchObject({ status: "pendente" });
  });

  it("cobranca_sem_link_gera_linhas_falhou_com_erro_sem_link", async () => {
    const { chamadas, resultado } = rodar([cobranca({ invoice_url: null, due_date: "2026-11-03" })]);
    await resultado;
    const linhas = linhasGravadas(chamadas);
    expect(linhas).toHaveLength(2);
    for (const l of linhas) expect(l).toMatchObject({ status: "falhou", erro: "sem link" });
  });

  it("virada_do_dia_usa_o_calendario_de_brasilia", async () => {
    // 02:50Z de 04/11 = 23:50 BRT de 03/11: vencimento em 04/11 ainda e VESPERA, nao vencimento.
    const { chamadas, resultado } = rodar([cobranca()], {
      agora: new Date("2026-11-04T02:50:00Z"),
    });
    await resultado;
    const linhas = linhasGravadas(chamadas);
    expect(linhas.every((l) => l["tipo"] === "lembrete_vespera")).toBe(true);
    // fora da janela: sai na abertura seguinte (08:00 BRT de 04/11)
    expect(linhas.every((l) => l["enviar_apos"] === "2026-11-04T11:00:00.000Z")).toBe(true);
  });

  it("dentro_da_janela_enviar_apos_e_agora", async () => {
    const { chamadas, resultado } = rodar([cobranca()]);
    await resultado;
    expect(linhasGravadas(chamadas)[0]?.["enviar_apos"]).toBe(AGORA.toISOString());
  });

  it("atraso_usa_o_nivel_e_os_dias_no_texto", async () => {
    const { chamadas, resultado } = rodar([
      cobranca({ due_date: "2026-10-31", status: "vencido" }),
    ]);
    await resultado;
    const zap = linhasGravadas(chamadas).find((l) => l["canal"] === "whatsapp")!;
    expect(zap["chave"]).toBe("atraso:c1:3:s1:whatsapp");
    expect(zap["texto"]).toBe("Atraso 3 Ana https://asaas.test/i/1");
  });

  it.each([
    ["aluno_inativo", { students: { ...cobranca().students, status: "inativo" } }],
    ["matricula_cancelada", { enrollments: { status: "cancelada", plan: null } }],
    ["cobranca_paga", { status: "pago" }],
  ])("%s_nao_gera_aviso", async (_nome, sobre) => {
    const { chamadas, resultado } = rodar([cobranca(sobre)]);
    expect(await resultado).toEqual({ criados: 0 });
    expect(gravou(chamadas, "notificacoes", "upsert")).toHaveLength(0);
  });

  it("menor_gera_linhas_para_o_responsavel_com_contato", async () => {
    const menor = {
      ...cobranca().students,
      is_minor: true,
      guardian_students: [
        {
          guardians: {
            id: "g1",
            full_name: "Maria Souza",
            phone: "11988887777",
            email: "maria@exemplo.com",
          },
        },
        { guardians: { id: "g2", full_name: "Joao Souza", phone: null, email: null } },
      ],
    };
    const { chamadas, resultado } = rodar([cobranca({ students: menor })]);
    await resultado;
    const linhas = linhasGravadas(chamadas);
    expect(linhas.map((l) => l["chave"])).toEqual(["lembrete_vespera:c1:0:g1:email"]);
    expect(linhas[0]).toMatchObject({
      destinatario_tipo: "responsavel",
      guardian_id: "g1",
      student_id: "s1",
    });
    // `nome` e do responsavel; `aluno` continua sendo o do aluno
    expect(String(linhas.find((l) => l["canal"] === "email")?.["texto"])).toContain(
      "Olá Maria, Ana Souza",
    );
  });

  it("com_chargeId_filtra_a_consulta_por_id", async () => {
    const { chamadas, resultado } = rodar([cobranca()], { chargeId: "c1" });
    await resultado;
    expect(gravou(chamadas, "charges", "eq").map((c) => c.args)).toContainEqual(["id", "c1"]);
  });

  it("modelo_ausente_loga_e_pula_sem_lancar", async () => {
    const erro = vi.spyOn(console, "error").mockImplementation(() => {});
    const f = fakeSupabase({
      charges: { data: [cobranca()] },
      whatsapp_templates: { data: [] },
      notificacoes: { data: [] },
    });
    expect(await gerarAvisos({ supabase: f.cliente, agora: AGORA })).toEqual({ criados: 0 });
    expect(erro).toHaveBeenCalled();
    expect(gravou(f.chamadas, "notificacoes", "upsert")).toHaveLength(0);
  });
});

describe("gerarAvisosDaCobranca (acelerador do webhook de atraso)", () => {
  it("gera_os_avisos_so_daquela_cobranca", async () => {
    const f = fakeSupabase({
      charges: { data: [cobranca({ due_date: "2026-11-02" })] },
      whatsapp_templates: { data: modelos },
      notificacoes: { data: [{ id: "n1" }] },
    });
    await gerarAvisosDaCobranca(f.cliente, "c1", AGORA);
    expect(gravou(f.chamadas, "charges", "eq").map((c) => c.args)).toContainEqual(["id", "c1"]);
    expect(gravou(f.chamadas, "notificacoes", "upsert")).toHaveLength(1);
  });

  it("falha_ao_gerar_e_logada_e_nunca_lancada", async () => {
    const erro = vi.spyOn(console, "error").mockImplementation(() => {});
    const f = fakeSupabase({ charges: { error: { message: "banco fora do ar" } } });
    await expect(gerarAvisosDaCobranca(f.cliente, "c1", AGORA)).resolves.toBeUndefined();
    expect(erro).toHaveBeenCalled();
  });
});

describe("gerarAvisos: consulta filtrada e paginada (revisão I4)", () => {
  const args = (chamadas: Parameters<typeof gravou>[0], metodo: string) =>
    gravou(chamadas, "charges", metodo).map((c) => c.args);

  it("filtra_no_banco_matricula_ativa_aluno_elegivel_e_vencimento_ate_amanha", async () => {
    const { chamadas, resultado } = rodar([cobranca()]);
    await resultado;
    // Matrícula pendente (cadastro que ainda não pagou a 1ª cobrança) também entra na consulta; a régua decide o que vale.
    expect(args(chamadas, "in")).toContainEqual(["enrollments.status", ["ativa", "pendente"]]);
    expect(args(chamadas, "in")).toContainEqual(["students.status", ["ativo", "inadimplente", "inativo"]]);
    expect(args(chamadas, "lte")).toContainEqual(["due_date", "2026-11-04"]);
  });

  it("o_amanha_do_filtro_e_o_de_brasilia_na_virada_do_dia", async () => {
    // 02:50Z de 04/11 = 23:50 BRT de 03/11: "hoje" é 03/11, então o limite é 04/11 (e não 05/11)
    const { chamadas, resultado } = rodar([cobranca()], {
      agora: new Date("2026-11-04T02:50:00Z"),
    });
    await resultado;
    expect(args(chamadas, "lte")).toContainEqual(["due_date", "2026-11-04"]);
  });

  it("le_em_paginas_ate_a_ultima_incompleta_para_nao_perder_cobranca_no_limite_do_postgrest", async () => {
    const PAGINA = 500;
    const cheia = Array.from({ length: PAGINA }, (_, i) => cobranca({ id: `c${i}` }));
    let chamada = 0;
    const f = fakeSupabase({
      charges: () => ({ data: chamada++ === 0 ? cheia : [cobranca({ id: "ultima" })] }),
      whatsapp_templates: { data: modelos },
      notificacoes: { data: [] },
    });
    await gerarAvisos({ supabase: f.cliente, agora: AGORA });
    expect(args(f.chamadas, "range")).toEqual([
      [0, PAGINA - 1],
      [PAGINA, 2 * PAGINA - 1],
    ]);
    // 501 cobranças x 1 canal (véspera só por e-mail)
    expect((gravou(f.chamadas, "notificacoes", "upsert")[0]?.args[0] as unknown[]).length).toBe(
      501,
    );
  });

  it("pagina_unica_quando_vem_menos_que_o_tamanho_da_pagina", async () => {
    const { chamadas, resultado } = rodar([cobranca()]);
    await resultado;
    expect(args(chamadas, "range")).toEqual([[0, 499]]);
  });

  it("com_chargeId_le_so_uma_pagina", async () => {
    const f = fakeSupabase({
      charges: { data: Array.from({ length: 500 }, (_, i) => cobranca({ id: `c${i}` })) },
      whatsapp_templates: { data: modelos },
      notificacoes: { data: [] },
    });
    await gerarAvisos({ supabase: f.cliente, agora: AGORA, chargeId: "c1" });
    expect(args(f.chamadas, "range")).toHaveLength(1);
  });
});

describe("gerarAvisos: cobrança de produto (revisão I1)", () => {
  // A cobrança de produto já foi anunciada na criação (`cobranca_avulsa`). Os modelos de véspera e de vencimento falam
  // em "mensalidade" e "plano": mandá-los para "Graduação 2026" seria uma segunda mensagem, e errada.
  it("produto_que_vence_amanha_nao_gera_lembrete_de_mensalidade", async () => {
    const { chamadas, resultado } = rodar([cobranca({ product_id: "p1" })]);
    expect(await resultado).toEqual({ criados: 0 });
    expect(gravou(chamadas, "notificacoes", "upsert")).toHaveLength(0);
  });

  it("produto_que_vence_hoje_nao_gera_aviso_de_vencimento", async () => {
    const { chamadas, resultado } = rodar([cobranca({ product_id: "p1", due_date: "2026-11-03" })]);
    await resultado;
    expect(gravou(chamadas, "notificacoes", "upsert")).toHaveLength(0);
  });

  it("produto_em_atraso_continua_avisado_como_qualquer_cobranca_em_aberto", async () => {
    const { chamadas, resultado } = rodar([
      cobranca({ product_id: "p1", due_date: "2026-11-02", status: "vencido" }),
    ]);
    await resultado;
    const l = linhasGravadas(chamadas);
    expect(l.map((x) => `${x["tipo"]}|${x["canal"]}`)).toEqual(["atraso|whatsapp", "atraso|email"]);
  });

  it("mensalidade_sem_produto_segue_a_regua_normal", async () => {
    const { chamadas, resultado } = rodar([cobranca({ product_id: null })]);
    await resultado;
    expect(linhasGravadas(chamadas).every((x) => x["tipo"] === "lembrete_vespera")).toBe(true);
  });
});

describe("resolverDestinatarios: dependente adulto (cônjuge) com titular pagador", () => {
  const conjuge = { id: "s2", nome: "Ana", isMinor: false, telefone: "11999990001", email: null };
  const titular = { id: "g1", nome: "Luiz", telefone: "11999990002", email: null, pagadorDeAdulto: true };
  it("aviso de cobrança vai ao cônjuge E ao titular que paga", () => {
    const d = resolverDestinatarios(conjuge, [titular], { incluirPagadorDeAdulto: true });
    expect(d.map((x) => `${x.tipo}:${x.guardianId ?? x.studentId}`)).toEqual(["aluno:s2", "responsavel:g1"]);
  });
  it("sem a opção (graduação, ausência...), só o cônjuge recebe", () => {
    expect(resolverDestinatarios(conjuge, [titular]).map((x) => x.tipo)).toEqual(["aluno"]);
  });
  it("responsável de menor continua igual (só o responsável)", () => {
    const filho = { id: "s3", nome: "Pedro", isMinor: true, telefone: null, email: null };
    expect(resolverDestinatarios(filho, [{ ...titular, pagadorDeAdulto: false }], { incluirPagadorDeAdulto: true }).map((x) => x.tipo)).toEqual(["responsavel"]);
  });
  it("titular sem contato não vira destinatário", () => {
    expect(resolverDestinatarios(conjuge, [{ ...titular, telefone: null }], { incluirPagadorDeAdulto: true }).map((x) => x.tipo)).toEqual(["aluno"]);
  });
});

describe("gerarAvisos: WhatsApp de cobrança só no vencimento e no atraso", () => {
  it("vencimento_hoje_gera_whatsapp_e_email", async () => {
    const { chamadas, resultado } = rodar([cobranca({ due_date: "2026-11-03" })]);
    await resultado;
    expect(linhasGravadas(chamadas).map((l) => `${l["tipo"]}|${l["canal"]}`)).toEqual(["vencimento|whatsapp", "vencimento|email"]);
  });

  it("vespera_nunca_gera_whatsapp_mas_atraso_gera", async () => {
    const a = rodar([cobranca({ due_date: "2026-11-04" })]);
    await a.resultado;
    expect(linhasGravadas(a.chamadas).some((l) => l["canal"] === "whatsapp")).toBe(false);
    const b = rodar([cobranca({ due_date: "2026-10-27", status: "vencido" })]);
    await b.resultado;
    expect(linhasGravadas(b.chamadas).some((l) => l["tipo"] === "atraso" && l["canal"] === "whatsapp")).toBe(true);
  });
});
