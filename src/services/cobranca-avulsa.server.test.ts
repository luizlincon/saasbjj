import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fakeSupabase, gravou, type Resposta } from "@/test/fake-supabase";

const enfileirar = vi.fn();
vi.mock("./avisos/enfileirar.server", () => ({
  enfileirarAvisoAoAluno: (...a: unknown[]) => enfileirar(...a),
}));

import { cobrarProdutoEmMassa } from "./cobranca-avulsa.server";

const AGORA = new Date("2026-11-03T15:00:00Z"); // 12:00 BRT, dia 03/11
const VENC = "2026-11-10";

const PRODUTO = { id: "p1", name: "Graduação 2026", amount: 150, active: true };

const adulto = (id: string, nome: string, sobre: Record<string, unknown> = {}) => ({
  id,
  full_name: nome,
  cpf: "52998224725",
  email: `${id}@exemplo.com`,
  phone: "11999998888",
  is_minor: false,
  guardian_students: [],
  ...sobre,
});

const menor = (id: string, nome: string, responsaveis: unknown[]) =>
  adulto(id, nome, { is_minor: true, cpf: null, guardian_students: responsaveis });

const responsavel = (
  nome: string,
  cpf: string | null,
  pagador: boolean,
  extra: { id?: string; created_at?: string } = {},
) => ({
  id: extra.id ?? `gs-${nome}`,
  created_at: extra.created_at ?? "2026-01-01T00:00:00Z",
  is_payer: pagador,
  guardians: { full_name: nome, cpf, email: "resp@exemplo.com", phone: "11977776666" },
});

const PAGAMENTO = {
  id: "pay_1",
  invoiceUrl: "https://asaas.exemplo/i/1",
  pixQrCode: "QR1",
  pixCopyPaste: "copiaecola1",
};

type Op = "select" | "insert" | "update" | "delete";
const CORRIDA = { message: "duplicate key value", code: "23505" };

function montar(
  cenario: {
    produto?: unknown;
    alunos?: unknown[];
    matriculas?: string[];
    jaCobrados?: string[];
    /** Resposta por operação na tabela `charges` (o que não for informado usa o caminho feliz). */
    charges?: Partial<Record<Op, Resposta>>;
    erroAlunos?: unknown;
  } = {},
) {
  /** Ordem em que banco (charges), Asaas e aviso foram acionados. */
  const ordem: string[] = [];
  const f = fakeSupabase({
    products: { data: cenario.produto === undefined ? PRODUTO : cenario.produto },
    students: { data: cenario.alunos ?? [adulto("s1", "Ana Souza")], error: cenario.erroAlunos },
    enrollments: {
      data: (cenario.matriculas ?? ["s1"]).map((s) => ({ id: `m-${s}`, student_id: s })),
    },
    charges: (metodos) => {
      const op: Op = metodos.includes("insert")
        ? "insert"
        : metodos.includes("update")
          ? "update"
          : metodos.includes("delete")
            ? "delete"
            : "select";
      ordem.push(`db:${op}`);
      const padrao: Record<Op, Resposta> = {
        select: { data: (cenario.jaCobrados ?? []).map((s) => ({ student_id: s })) },
        insert: { data: { id: "c1" } },
        update: {},
        delete: {},
      };
      return cenario.charges?.[op] ?? padrao[op];
    },
  });
  const asaas = {
    getOrCreateCustomer: vi.fn(async (_: unknown) => {
      ordem.push("asaas:cliente");
      return { id: "cus_1" };
    }),
    createPayment: vi.fn(async (_: unknown) => {
      ordem.push("asaas:pagamento");
      return PAGAMENTO;
    }),
    deletePayment: vi.fn(async (_: string) => {
      ordem.push("asaas:cancelar");
      return { deleted: true };
    }),
  };
  enfileirar.mockImplementation(async () => {
    ordem.push("aviso");
    return { criados: 2 };
  });
  const rodar = (ids: string[], extra: { vencimento?: string } = {}) =>
    cobrarProdutoEmMassa({
      supabase: f.cliente,
      asaas,
      productId: "p1",
      studentIds: ids,
      dueDate: extra.vencimento ?? VENC,
      criadoPor: "u-admin",
      agora: AGORA,
    });
  return { ...f, asaas, rodar, ordem };
}

beforeEach(() => enfileirar.mockReset());
afterEach(() => vi.restoreAllMocks());

describe("cobrarProdutoEmMassa: caminho feliz", () => {
  it("reserva_a_linha_em_charges_cria_no_asaas_com_externalReference_e_atualiza_a_linha", async () => {
    const { rodar, asaas, chamadas } = montar();
    const { resultados } = await rodar(["s1"]);

    expect(resultados).toEqual([
      { studentId: "s1", nome: "Ana Souza", status: "cobrado", chargeId: "c1" },
    ]);
    expect(gravou(chamadas, "charges", "insert")[0]?.args[0]).toEqual({
      student_id: "s1",
      enrollment_id: "m-s1",
      amount: 150,
      due_date: VENC,
      status: "pendente",
      origin: "produto",
      product_id: "p1",
      description: "Graduação 2026",
      created_by: "u-admin",
    });
    expect(asaas.getOrCreateCustomer).toHaveBeenCalledWith({
      name: "Ana Souza",
      cpfCnpj: "52998224725",
      email: "s1@exemplo.com",
      mobilePhone: "11999998888",
    });
    expect(asaas.createPayment).toHaveBeenCalledWith({
      customer: "cus_1",
      billingType: "PIX",
      value: 150,
      dueDate: VENC,
      description: "Graduação 2026",
      externalReference: "c1",
    });
    expect(gravou(chamadas, "charges", "update")[0]?.args[0]).toEqual({
      asaas_payment_id: "pay_1",
      invoice_url: "https://asaas.exemplo/i/1",
      pix_qr_code: "QR1",
      pix_copy_paste: "copiaecola1",
      payment_method: "pix",
    });
    expect(gravou(chamadas, "charges", "eq").map((c) => c.args)).toContainEqual(["id", "c1"]);
    expect(gravou(chamadas, "charges", "delete")).toHaveLength(0);
  });

  it("ordem_das_chamadas_reserva_antes_do_asaas_e_aviso_so_depois_da_atualizacao", async () => {
    const { rodar, ordem } = montar();
    await rodar(["s1"]);
    expect(ordem).toEqual([
      "db:select", // checagem de "já cobrado"
      "db:insert", // reserva (trava o índice único)
      "asaas:cliente",
      "asaas:pagamento",
      "db:update", // grava o id do Asaas na linha
      "aviso",
    ]);
  });

  it("avisa_o_aluno_com_o_link_e_valor_e_data_formatados", async () => {
    const { rodar, cliente } = montar();
    await rodar(["s1"]);
    expect(enfileirar).toHaveBeenCalledTimes(1);
    expect(enfileirar).toHaveBeenCalledWith({
      supabase: cliente,
      studentId: "s1",
      tipo: "cobranca_avulsa",
      evento: "c1",
      chargeId: "c1",
      variaveis: {
        produto: "Graduação 2026",
        valor: "R$ 150,00",
        data_vencimento: "10/11/2026",
        link_regularizacao: "https://asaas.exemplo/i/1",
      },
      agora: AGORA,
    });
  });

  it("falha_do_aviso_e_logada_e_nao_desfaz_a_cobranca", async () => {
    const erro = vi.spyOn(console, "error").mockImplementation(() => {});
    const { rodar, chamadas, asaas } = montar();
    enfileirar.mockRejectedValueOnce(new Error("fila fora do ar"));
    const { resultados } = await rodar(["s1"]);
    expect(resultados[0]).toMatchObject({ status: "cobrado", chargeId: "c1" });
    expect(erro).toHaveBeenCalled();
    expect(gravou(chamadas, "charges", "delete")).toHaveLength(0);
    expect(asaas.deletePayment).not.toHaveBeenCalled();
  });
});

describe("cobrarProdutoEmMassa: corrida e reversões (sem pagamento órfão no Asaas)", () => {
  it("corrida_violacao_do_indice_unico_vira_ja_cobrado_e_o_asaas_nunca_e_chamado", async () => {
    const { rodar, asaas, chamadas } = montar({ charges: { insert: { error: CORRIDA } } });
    const { resultados } = await rodar(["s1"]);
    expect(resultados[0]).toMatchObject({ studentId: "s1", status: "ja_cobrado" });
    expect(asaas.getOrCreateCustomer).not.toHaveBeenCalled();
    expect(asaas.createPayment).not.toHaveBeenCalled();
    expect(gravou(chamadas, "charges", "update")).toHaveLength(0);
    expect(enfileirar).not.toHaveBeenCalled();
  });

  it("outro_erro_ao_reservar_vira_erro_do_aluno_sem_chamar_o_asaas", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const { rodar, asaas } = montar({
      charges: { insert: { error: { message: "sem permissão" } } },
    });
    const { resultados } = await rodar(["s1"]);
    expect(resultados[0]).toMatchObject({
      status: "erro",
      erro: expect.stringContaining("sem permissão"),
    });
    expect(asaas.createPayment).not.toHaveBeenCalled();
  });

  it("falha_do_asaas_ao_criar_o_pagamento_apaga_a_reserva", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const { rodar, asaas, chamadas, ordem } = montar();
    asaas.createPayment.mockRejectedValueOnce(new Error("Asaas API error: 400"));
    const { resultados } = await rodar(["s1"]);
    expect(resultados[0]).toMatchObject({
      status: "erro",
      erro: expect.stringContaining("Asaas API error: 400"),
    });
    expect(resultados[0]?.chargeId).toBeUndefined();
    expect(gravou(chamadas, "charges", "delete")).toHaveLength(1);
    expect(gravou(chamadas, "charges", "eq").map((c) => c.args)).toContainEqual(["id", "c1"]);
    expect(asaas.deletePayment).not.toHaveBeenCalled();
    expect(ordem.at(-1)).toBe("db:delete");
    expect(enfileirar).not.toHaveBeenCalled();
  });

  it("falha_ao_criar_o_cliente_no_asaas_tambem_apaga_a_reserva", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const { rodar, asaas, chamadas } = montar();
    asaas.getOrCreateCustomer.mockRejectedValueOnce(new Error("sem rede"));
    const { resultados } = await rodar(["s1"]);
    expect(resultados[0]).toMatchObject({
      status: "erro",
      erro: expect.stringContaining("sem rede"),
    });
    expect(asaas.createPayment).not.toHaveBeenCalled();
    expect(gravou(chamadas, "charges", "delete")).toHaveLength(1);
  });

  it("falha_do_asaas_e_do_delete_da_reserva_reporta_a_cobranca_local_que_sobrou", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const { rodar, asaas } = montar({ charges: { delete: { error: { message: "rls" } } } });
    asaas.createPayment.mockRejectedValueOnce(new Error("Asaas API error: 500"));
    const { resultados } = await rodar(["s1"]);
    expect(resultados[0]?.status).toBe("erro");
    expect(resultados[0]?.erro).toContain("Asaas API error: 500");
    expect(resultados[0]?.erro).toContain("c1");
    expect(resultados[0]?.erro).toMatch(/sem pagamento/i);
  });

  it("falha_ao_atualizar_a_linha_cancela_o_pagamento_no_asaas_e_apaga_a_linha", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const { rodar, asaas, chamadas, ordem } = montar({
      charges: { update: { error: { message: "timeout no banco" } } },
    });
    const { resultados } = await rodar(["s1"]);
    expect(resultados[0]).toMatchObject({
      status: "erro",
      erro: expect.stringContaining("timeout no banco"),
    });
    expect(resultados[0]?.chargeId).toBeUndefined();
    expect(asaas.deletePayment).toHaveBeenCalledWith("pay_1");
    expect(gravou(chamadas, "charges", "delete")).toHaveLength(1);
    expect(ordem).toEqual([
      "db:select",
      "db:insert",
      "asaas:cliente",
      "asaas:pagamento",
      "db:update",
      "asaas:cancelar",
      "db:delete",
    ]);
    expect(enfileirar).not.toHaveBeenCalled();
  });

  it("falha_do_cancelamento_no_asaas_reporta_os_dois_ids_e_mantem_a_linha_para_conferencia", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const { rodar, asaas, chamadas } = montar({
      charges: { update: { error: { message: "timeout no banco" } } },
    });
    asaas.deletePayment.mockRejectedValueOnce(new Error("Asaas fora do ar"));
    const { resultados } = await rodar(["s1"]);
    expect(resultados[0]?.status).toBe("erro");
    expect(resultados[0]?.erro).toContain("pay_1");
    expect(resultados[0]?.erro).toContain("c1");
    expect(resultados[0]?.erro).toMatch(/confira/i);
    expect(gravou(chamadas, "charges", "delete")).toHaveLength(0);
    expect(enfileirar).not.toHaveBeenCalled();
  });

  it("cancelou_no_asaas_mas_nao_apagou_a_linha_reporta_a_linha_sem_pagamento", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const { rodar } = montar({
      charges: { update: { error: { message: "timeout" } }, delete: { error: { message: "rls" } } },
    });
    const { resultados } = await rodar(["s1"]);
    expect(resultados[0]?.status).toBe("erro");
    expect(resultados[0]?.erro).toContain("c1");
    expect(resultados[0]?.erro).toMatch(/sem pagamento/i);
  });

  it("falha_de_um_aluno_nao_para_os_outros_e_a_mensagem_do_erro_vem_no_resultado", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const { rodar, asaas } = montar({
      alunos: [adulto("s1", "Ana"), adulto("s2", "Bia"), adulto("s3", "Caio")],
      matriculas: ["s1", "s2", "s3"],
    });
    asaas.createPayment
      .mockResolvedValueOnce({ ...PAGAMENTO, id: "pay_a" })
      .mockRejectedValueOnce(new Error("Asaas API error: 400"))
      .mockResolvedValueOnce({ ...PAGAMENTO, id: "pay_c" });

    const { resultados } = await rodar(["s1", "s2", "s3"]);
    expect(resultados.map((r) => [r.studentId, r.status])).toEqual([
      ["s1", "cobrado"],
      ["s2", "erro"],
      ["s3", "cobrado"],
    ]);
    expect(resultados[1]?.erro).toContain("Asaas API error: 400");
    expect(resultados[1]?.chargeId).toBeUndefined();
  });
});

describe("cobrarProdutoEmMassa: regras de seleção", () => {
  it("menor_cobra_o_responsavel_pagador_e_ignora_responsavel_que_nao_paga", async () => {
    const { rodar, asaas } = montar({
      alunos: [
        menor("s2", "Davi Kids", [
          responsavel("Tio Nao Paga", "11144477735", false),
          responsavel("Maria Mae", "39053344705", true),
        ]),
      ],
      matriculas: ["s2"],
    });
    const { resultados } = await rodar(["s2"]);
    expect(resultados[0]).toMatchObject({ studentId: "s2", status: "cobrado" });
    expect(asaas.getOrCreateCustomer).toHaveBeenCalledWith(
      expect.objectContaining({ name: "Maria Mae", cpfCnpj: "39053344705" }),
    );
  });

  it("dois_pagadores_escolhe_o_vinculo_mais_antigo_e_desempata_pelo_id_qualquer_que_seja_a_ordem_da_lista", async () => {
    const velho = responsavel("Pai Antigo", "11144477735", true, {
      id: "gs-2",
      created_at: "2025-01-01T00:00:00Z",
    });
    const novo = responsavel("Mae Nova", "39053344705", true, {
      id: "gs-1",
      created_at: "2026-06-01T00:00:00Z",
    });
    for (const ordemDaLista of [
      [novo, velho],
      [velho, novo],
    ]) {
      const { rodar, asaas } = montar({
        alunos: [menor("s2", "Davi", ordemDaLista)],
        matriculas: ["s2"],
      });
      await rodar(["s2"]);
      expect(asaas.getOrCreateCustomer).toHaveBeenCalledWith(
        expect.objectContaining({ name: "Pai Antigo" }),
      );
    }

    const a = responsavel("Ana Resp", "11144477735", true, {
      id: "gs-a",
      created_at: "2026-01-01T00:00:00Z",
    });
    const b = responsavel("Bia Resp", "39053344705", true, {
      id: "gs-b",
      created_at: "2026-01-01T00:00:00Z",
    });
    for (const ordemDaLista of [
      [b, a],
      [a, b],
    ]) {
      const { rodar, asaas } = montar({
        alunos: [menor("s2", "Davi", ordemDaLista)],
        matriculas: ["s2"],
      });
      await rodar(["s2"]);
      expect(asaas.getOrCreateCustomer).toHaveBeenCalledWith(
        expect.objectContaining({ name: "Ana Resp" }),
      );
    }
  });

  it("pede_created_at_e_id_do_vinculo_para_poder_desempatar", async () => {
    const { rodar, chamadas } = montar();
    await rodar(["s1"]);
    const select = gravou(chamadas, "students", "select")[0]?.args[0] as string;
    expect(select).toContain("guardian_students(id, created_at, is_payer");
  });

  it("menor_sem_responsavel_pagador_vira_sem_cpf_e_nao_chama_o_asaas", async () => {
    const { rodar, asaas } = montar({
      alunos: [menor("s2", "Davi Kids", [responsavel("Tio", "11144477735", false)])],
      matriculas: ["s2"],
    });
    const { resultados } = await rodar(["s2"]);
    expect(resultados[0]).toMatchObject({
      status: "sem_cpf",
      erro: expect.stringMatching(/respons[aá]vel/i),
    });
    expect(asaas.getOrCreateCustomer).not.toHaveBeenCalled();
  });

  it("pagador_sem_cpf_ou_com_cpf_incompleto_vira_sem_cpf", async () => {
    const { rodar, asaas, chamadas } = montar({
      alunos: [
        adulto("s1", "Ana", { cpf: null }),
        menor("s2", "Davi", [responsavel("Maria", "123", true)]),
      ],
      matriculas: ["s1", "s2"],
    });
    const { resultados } = await rodar(["s1", "s2"]);
    expect(resultados.map((r) => r.status)).toEqual(["sem_cpf", "sem_cpf"]);
    expect(asaas.createPayment).not.toHaveBeenCalled();
    expect(gravou(chamadas, "charges", "insert")).toHaveLength(0);
  });

  it("sem_matricula_ativa_nao_cobra_nem_chama_o_asaas", async () => {
    const { rodar, asaas, chamadas } = montar({ matriculas: [] });
    const { resultados } = await rodar(["s1"]);
    expect(resultados[0]).toMatchObject({ studentId: "s1", status: "sem_matricula_ativa" });
    expect(asaas.getOrCreateCustomer).not.toHaveBeenCalled();
    expect(gravou(chamadas, "charges", "insert")).toHaveLength(0);
    expect(enfileirar).not.toHaveBeenCalled();
  });

  it("ja_cobrado_quando_existe_cobranca_nao_cancelada_do_mesmo_produto_e_nao_cobra_de_novo", async () => {
    const { rodar, asaas, chamadas } = montar({ jaCobrados: ["s1"] });
    const { resultados } = await rodar(["s1"]);
    expect(resultados[0]).toMatchObject({ studentId: "s1", status: "ja_cobrado" });
    expect(asaas.createPayment).not.toHaveBeenCalled();
    expect(gravou(chamadas, "charges", "insert")).toHaveLength(0);
  });

  it("consulta_matricula_ativa_e_cobranca_existente_nao_cancelada_do_produto_pelos_filtros_certos", async () => {
    const { rodar, chamadas } = montar();
    await rodar(["s1"]);
    expect(gravou(chamadas, "enrollments", "eq").map((c) => c.args)).toContainEqual([
      "status",
      "ativa",
    ]);
    const eqCharges = gravou(chamadas, "charges", "eq").map((c) => c.args);
    expect(eqCharges).toContainEqual(["product_id", "p1"]);
    expect(gravou(chamadas, "charges", "neq").map((c) => c.args)).toContainEqual([
      "status",
      "cancelado",
    ]);
  });

  it("le_alunos_matriculas_e_cobrancas_em_lotes_de_100_ids", async () => {
    const ids = Array.from({ length: 200 }, (_, i) => `s${i}`);
    const { rodar, chamadas } = montar({
      alunos: ids.map((id) => adulto(id, `Aluno ${id}`)),
      matriculas: ids,
    });
    await rodar(ids);
    for (const tabela of ["students", "enrollments"]) {
      const consultas = gravou(chamadas, tabela, "in");
      expect(consultas.map((c) => (c.args[1] as string[]).length)).toEqual([100, 100]);
      expect(consultas.flatMap((c) => c.args[1] as string[])).toEqual(ids);
    }
    const existentes = gravou(chamadas, "charges", "in");
    expect(existentes.map((c) => (c.args[1] as string[]).length)).toEqual([100, 100]);
  });

  it.each([
    ["inexistente", null],
    ["inativo", { ...PRODUTO, active: false }],
  ])("produto_%s_recusa_o_lote_inteiro_antes_de_qualquer_cobranca", async (_nome, produto) => {
    const { rodar, asaas, chamadas } = montar({ produto });
    await expect(rodar(["s1"])).rejects.toThrow(/produto/i);
    expect(asaas.getOrCreateCustomer).not.toHaveBeenCalled();
    expect(gravou(chamadas, "charges", "insert")).toHaveLength(0);
  });

  it("vencimento_no_passado_recusa_o_lote", async () => {
    const { rodar, asaas } = montar();
    await expect(rodar(["s1"], { vencimento: "2026-11-02" })).rejects.toThrow(/anterior a hoje/i);
    expect(asaas.getOrCreateCustomer).not.toHaveBeenCalled();
  });

  it("lote_vazio_ou_acima_de_200_recusa", async () => {
    const { rodar } = montar();
    await expect(rodar([])).rejects.toThrow(/pelo menos um/i);
    const muitos = Array.from({ length: 201 }, (_, i) => `s${i}`);
    await expect(rodar(muitos)).rejects.toThrow(/200/);
  });

  it("aluno_nao_encontrado_vira_erro_e_ids_repetidos_sao_cobrados_uma_vez", async () => {
    const { rodar, asaas } = montar();
    const { resultados } = await rodar(["s1", "s1", "fantasma"]);
    expect(resultados.map((r) => [r.studentId, r.status])).toEqual([
      ["s1", "cobrado"],
      ["fantasma", "erro"],
    ]);
    expect(asaas.createPayment).toHaveBeenCalledTimes(1);
  });

  it("erro_na_leitura_dos_alunos_derruba_o_lote_antes_de_cobrar", async () => {
    const { rodar, asaas } = montar({ erroAlunos: { message: "permissão negada" } });
    await expect(rodar(["s1"])).rejects.toBeDefined();
    expect(asaas.getOrCreateCustomer).not.toHaveBeenCalled();
  });
});

describe("cobrarProdutoEmMassa: tempo esgotado no Asaas", () => {
  it("aponta_a_referencia_externa_porque_o_asaas_pode_ter_criado_mesmo_assim", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const { rodar, asaas, chamadas } = montar();
    const tempo = new Error("The operation was aborted due to timeout");
    tempo.name = "TimeoutError";
    asaas.createPayment.mockRejectedValueOnce(tempo);
    const { resultados } = await rodar(["s1"]);
    expect(resultados[0]?.status).toBe("erro");
    expect(resultados[0]?.erro).toContain("c1");
    expect(resultados[0]?.erro).toMatch(/confira pela refer[êe]ncia/i);
    expect(gravou(chamadas, "charges", "delete")).toHaveLength(1);
  });
});
