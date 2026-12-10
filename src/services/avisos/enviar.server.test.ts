import { describe, expect, it, vi } from "vitest";
import type { CanalEnvio, MensagemEnvio, ResultadoEnvio } from "@/lib/avisos/tipos";
import { fakeSupabase, gravou } from "@/test/fake-supabase";
import { ATRASOS_RETENTATIVA_MIN, enviarPendentes } from "./enviar.server";

const DENTRO = new Date("2026-11-03T15:00:00Z"); // 12:00 BRT
const FORA = new Date("2026-11-04T00:00:00Z"); // 21:00 BRT

const linha = (sobre: Record<string, unknown> = {}) => ({
  id: "n1",
  canal: "whatsapp",
  destino: "5511999998888",
  assunto: null,
  texto: "oi",
  template_key: "atraso",
  variaveis: { nome: "Ana", link_regularizacao: "https://asaas.test/i/1" },
  charge_id: "c1",
  tentativas: 0,
  status: "pendente",
  ...sobre,
});

const canalQue = (r: ResultadoEnvio) =>
  ({ enviar: vi.fn(async (_m: MensagemEnvio) => r) }) satisfies CanalEnvio;

interface Opcoes {
  linhas?: unknown[];
  cobranca?: unknown;
  /** `true`: a leitura da cobrança volta sem linha (cobrança apagada). */
  semCobranca?: boolean;
  /** Erro na leitura da cobrança. */
  erroCobranca?: unknown;
  /** Corpo do modelo em `whatsapp_templates` (para refazer texto sem link). */
  modelo?: unknown;
  reserva?: unknown[];
  agora?: Date;
  whatsapp?: CanalEnvio | null;
  email?: CanalEnvio | null;
  asaas?: { buscarPagamento: (id: string) => Promise<{ status?: string | null }> } | null;
}

function rodar(o: Opcoes = {}) {
  const f = fakeSupabase({
    // listagem (sem update) devolve as linhas; update(...).select() devolve a reserva
    notificacoes: (metodos) =>
      metodos.includes("update")
        ? { data: o.reserva ?? [{ id: "n1" }] }
        : { data: o.linhas ?? [linha()] },
    charges: o.erroCobranca
      ? { error: o.erroCobranca }
      : o.semCobranca
        ? { data: null }
        : { data: o.cobranca ?? { status: "pendente", invoice_url: "https://asaas.test/i/1" } },
    whatsapp_templates: { data: o.modelo ?? null },
  });
  const resultado = enviarPendentes({
    supabase: f.cliente,
    whatsapp: o.whatsapp === undefined ? canalQue({ ok: true, idExterno: "W1" }) : o.whatsapp,
    email: o.email === undefined ? canalQue({ ok: true, idExterno: "E1" }) : o.email,
    agora: o.agora ?? DENTRO,
    asaas: o.asaas ?? null,
  });
  return { ...f, resultado };
}

const atualizacoes = (chamadas: Parameters<typeof gravou>[0]) =>
  gravou(chamadas, "notificacoes", "update").map((c) => c.args[0] as Record<string, unknown>);

describe("enviarPendentes: canal desconectado", () => {
  const canalForaDoAr = () => ({ enviar: vi.fn(async (_m: MensagemEnvio) => ({ ok: true, idExterno: "W1" }) as ResultadoEnvio), disponivel: vi.fn(async () => false) });

  it("adia_sem_chamar_o_provedor_e_sem_gastar_tentativa", async () => {
    const whatsapp = canalForaDoAr();
    const { chamadas, resultado } = rodar({ whatsapp, linhas: [linha({ id: "a" }), linha({ id: "b" })] });
    expect(await resultado).toMatchObject({ enviadas: 0, falhas: 0, adiadas: 2 });
    expect(whatsapp.enviar).not.toHaveBeenCalled();
    expect(whatsapp.disponivel).toHaveBeenCalledTimes(1); // uma consulta por ciclo, não uma por aviso
    expect(atualizacoes(chamadas).some((u) => "tentativas" in u || u["status"] === "enviando")).toBe(false);
  });

  it("canal_conectado_envia_normalmente", async () => {
    const whatsapp = { enviar: vi.fn(async (_m: MensagemEnvio) => ({ ok: true, idExterno: "W1" }) as ResultadoEnvio), disponivel: vi.fn(async () => true) };
    expect(await rodar({ whatsapp }).resultado).toMatchObject({ enviadas: 1 });
  });

  it("se_nao_consegue_perguntar_tenta_enviar_mesmo_assim", async () => {
    const whatsapp = { enviar: vi.fn(async (_m: MensagemEnvio) => ({ ok: true, idExterno: "W1" }) as ResultadoEnvio), disponivel: vi.fn(async () => Promise.reject(new Error("rede"))) };
    expect(await rodar({ whatsapp }).resultado).toMatchObject({ enviadas: 1 });
  });
});

describe("enviarPendentes: resultado do envio", () => {
  it("sucesso_grava_enviada_com_id_externo", async () => {
    const { chamadas, resultado } = rodar();
    expect(await resultado).toMatchObject({ enviadas: 1, falhas: 0 });
    expect(atualizacoes(chamadas)).toContainEqual(
      expect.objectContaining({ status: "enviada", id_externo: "W1", tentativas: 1 }),
    );
  });

  it("erro_permanente_grava_falhou_com_o_erro", async () => {
    const whatsapp = canalQue({ ok: false, permanente: true, erro: "numero invalido" });
    const { chamadas, resultado } = rodar({ whatsapp });
    expect(await resultado).toMatchObject({ enviadas: 0, falhas: 1 });
    expect(atualizacoes(chamadas)).toContainEqual(
      expect.objectContaining({ status: "falhou", erro: "numero invalido" }),
    );
  });

  it("erro_transitorio_na_primeira_tentativa_volta_a_pendente_em_5_min", async () => {
    const whatsapp = canalQue({ ok: false, permanente: false, erro: "timeout" });
    const { chamadas, resultado } = rodar({ whatsapp });
    await resultado;
    expect(ATRASOS_RETENTATIVA_MIN).toEqual([5, 30, 180]);
    expect(atualizacoes(chamadas)).toContainEqual(
      expect.objectContaining({
        status: "pendente",
        tentativas: 1,
        enviar_apos: new Date(DENTRO.getTime() + 5 * 60_000).toISOString(),
      }),
    );
  });

  it("erro_transitorio_na_terceira_repeticao_espera_3h", async () => {
    const whatsapp = canalQue({ ok: false, erro: "timeout" });
    const { chamadas, resultado } = rodar({ whatsapp, linhas: [linha({ tentativas: 2 })] });
    await resultado;
    expect(atualizacoes(chamadas)).toContainEqual(
      expect.objectContaining({
        status: "pendente",
        tentativas: 3,
        enviar_apos: new Date(DENTRO.getTime() + 180 * 60_000).toISOString(),
      }),
    );
  });

  it("erro_transitorio_na_quarta_tentativa_desiste", async () => {
    const whatsapp = canalQue({ ok: false, erro: "timeout" });
    const { chamadas, resultado } = rodar({ whatsapp, linhas: [linha({ tentativas: 3 })] });
    await resultado;
    expect(atualizacoes(chamadas)).toContainEqual(
      expect.objectContaining({ status: "falhou", tentativas: 4 }),
    );
  });
});

describe("enviarPendentes: quando nao envia", () => {
  it.each(["pago", "cancelado", "estornado"])(
    "cobranca_%s_antes_do_envio_vira_cancelada",
    async (status) => {
      const whatsapp = canalQue({ ok: true, idExterno: "W1" });
      const { chamadas, resultado } = rodar({ whatsapp, cobranca: { status } });
      expect(await resultado).toMatchObject({ canceladas: 1, enviadas: 0 });
      expect(whatsapp.enviar).not.toHaveBeenCalled();
      expect(atualizacoes(chamadas)).toContainEqual(
        expect.objectContaining({ status: "cancelada" }),
      );
    },
  );

  describe("pagou adiantado no Asaas (portal ainda sem baixa)", () => {
    const aberta = { status: "pendente", invoice_url: "https://asaas.test/i/1", asaas_payment_id: "pay_1" };

    it.each(["RECEIVED", "CONFIRMED", "RECEIVED_IN_CASH"])("asaas_%s_cancela_o_lembrete", async (status) => {
      const whatsapp = canalQue({ ok: true, idExterno: "W1" });
      const asaas = { buscarPagamento: vi.fn(async () => ({ status })) };
      const { chamadas, resultado } = rodar({ whatsapp, asaas, cobranca: aberta, linhas: [linha({ tipo: "lembrete_vespera" })] });
      expect(await resultado).toMatchObject({ canceladas: 1, enviadas: 0 });
      expect(whatsapp.enviar).not.toHaveBeenCalled();
      expect(atualizacoes(chamadas)).toContainEqual(expect.objectContaining({ status: "cancelada" }));
    });

    it("asaas_ainda_pendente_envia", async () => {
      const asaas = { buscarPagamento: vi.fn(async () => ({ status: "PENDING" })) };
      expect(await rodar({ asaas, cobranca: aberta, linhas: [linha({ tipo: "vencimento" })] }).resultado).toMatchObject({ enviadas: 1 });
    });

    it("falha_ao_consultar_o_asaas_nao_bloqueia_o_envio", async () => {
      const asaas = { buscarPagamento: vi.fn(async () => Promise.reject(new Error("rede"))) };
      expect(await rodar({ asaas, cobranca: aberta, linhas: [linha({ tipo: "vencimento" })] }).resultado).toMatchObject({ enviadas: 1 });
    });
  });

  it("whatsapp_de_vespera_que_ja_estava_na_fila_e_cancelado_sem_enviar", async () => {
    const whatsapp = canalQue({ ok: true, idExterno: "W1" });
    const r = await rodar({ whatsapp, linhas: [linha({ id: "v", tipo: "lembrete_vespera" })] }).resultado;
    expect(whatsapp.enviar).not.toHaveBeenCalled();
    expect(r).toMatchObject({ enviadas: 0, canceladas: 1 });
  });

  it("provedor_desligado_deixa_a_linha_pendente_e_nao_grava_nada_nela", async () => {
    const { chamadas, resultado } = rodar({ whatsapp: null });
    expect(await resultado).toMatchObject({ enviadas: 0, adiadas: 1 });
    expect(atualizacoes(chamadas).filter((u) => u["status"] === "enviando")).toHaveLength(0);
  });

  it("fora_da_janela_so_saem_os_avisos_do_momento_da_aula_experimental", async () => {
    const whatsapp = canalQue({ ok: true, idExterno: "W1" });
    const exp = (tipo: string, id: string) => linha({ id, tipo, charge_id: null, template_key: tipo, variaveis: {} });
    const { resultado } = rodar({
      whatsapp,
      agora: FORA,
      linhas: [exp("experimental_agendada", "a"), exp("experimental_lembrete", "b"), exp("experimental_pos", "c"), exp("atraso", "d")],
      reserva: [{ id: "x" }],
    });
    const r = await resultado;
    // 21h: confirmação e lembrete saem (a aula pode ser às 6h); o "como foi?" e a cobrança esperam a janela
    expect(whatsapp.enviar).toHaveBeenCalledTimes(2);
    expect(r.enviadas).toBe(2);
    expect(r.adiadas).toBe(2);
  });

  it("fora_da_janela_sem_aviso_da_experimental_nao_chama_o_canal_nem_o_banco_de_novo", async () => {
    const whatsapp = canalQue({ ok: true, idExterno: "W1" });
    const { resultado } = rodar({ whatsapp, agora: FORA, linhas: [linha({ tipo: "atraso" })] });
    const r = await resultado;
    expect(whatsapp.enviar).not.toHaveBeenCalled();
    expect(r.adiadas).toBe(1);
  });

  it("fora_da_janela_nao_chama_o_canal", async () => {
    const whatsapp = canalQue({ ok: true, idExterno: "W1" });
    const { resultado } = rodar({ whatsapp, agora: FORA });
    expect(await resultado).toMatchObject({ enviadas: 0, adiadas: 1 });
    expect(whatsapp.enviar).not.toHaveBeenCalled();
  });

  it("reserva_perdida_nao_chama_o_canal", async () => {
    const whatsapp = canalQue({ ok: true, idExterno: "W1" });
    const { resultado } = rodar({ whatsapp, reserva: [] });
    await resultado;
    expect(whatsapp.enviar).not.toHaveBeenCalled();
  });

  it("so_lista_whatsapp_e_email_nunca_painel", async () => {
    const { chamadas, resultado } = rodar();
    await resultado;
    const listagem = gravou(chamadas, "notificacoes", "in").map((c) => c.args);
    expect(listagem).toContainEqual(["canal", ["whatsapp", "email"]]);
  });
});

describe("enviarPendentes: manutencao da fila", () => {
  it("devolve_a_pendente_o_que_ficou_enviando_ha_mais_de_15_min", async () => {
    const { chamadas, resultado } = rodar({ linhas: [] });
    await resultado;
    const iguais = gravou(chamadas, "notificacoes", "eq").map((c) => c.args);
    const limites = gravou(chamadas, "notificacoes", "lt").map((c) => c.args);
    expect(atualizacoes(chamadas)[0]).toEqual({ status: "pendente" });
    expect(iguais[0]).toEqual(["status", "enviando"]);
    expect(limites[0]).toEqual([
      "updated_at",
      new Date(DENTRO.getTime() - 15 * 60_000).toISOString(),
    ]);
  });

  it("expira_o_que_passou_do_prazo_so_nos_canais_de_envio", async () => {
    const { chamadas, resultado } = rodar({ linhas: [] });
    await resultado;
    expect(atualizacoes(chamadas)[1]).toEqual({ status: "expirada" });
    expect(gravou(chamadas, "notificacoes", "lt").map((c) => c.args)).toContainEqual([
      "expira_em",
      DENTRO.toISOString(),
    ]);
  });
});

describe("enviarPendentes: mensagem entregue ao canal", () => {
  it("whatsapp_recebe_destino_texto_modelo_e_variaveis", async () => {
    const whatsapp = canalQue({ ok: true, idExterno: "W1" });
    const { resultado } = rodar({ whatsapp });
    await resultado;
    expect(whatsapp.enviar).toHaveBeenCalledWith({
      canal: "whatsapp",
      destino: "5511999998888",
      assunto: undefined,
      texto: "oi",
      templateKey: "atraso",
      variaveis: { nome: "Ana", link_regularizacao: "https://asaas.test/i/1" },
      idempotencia: "n1",
    });
  });

  it("linha_de_email_vai_para_o_canal_de_email_com_assunto", async () => {
    const whatsapp = canalQue({ ok: true, idExterno: "W1" });
    const email = canalQue({ ok: true, idExterno: "E1" });
    const { resultado } = rodar({
      whatsapp,
      email,
      linhas: [
        linha({ canal: "email", destino: "ana@exemplo.com", assunto: "Mensalidade em atraso" }),
      ],
    });
    await resultado;
    expect(whatsapp.enviar).not.toHaveBeenCalled();
    expect(email.enviar).toHaveBeenCalledWith(
      expect.objectContaining({
        canal: "email",
        destino: "ana@exemplo.com",
        assunto: "Mensalidade em atraso",
      }),
    );
  });

  it("aviso_sem_cobranca_nao_consulta_charges", async () => {
    const { chamadas, resultado } = rodar({
      linhas: [linha({ charge_id: null, template_key: "aviso_professor_atraso" })],
    });
    await resultado;
    expect(chamadas.filter((c) => c.tabela === "charges")).toHaveLength(0);
  });
});

describe("enviarPendentes: correções da revisão", () => {
  // I1: canal desligado não pode ocupar o lote do canal ligado
  it("canal_desligado_nao_entra_na_listagem_do_lote", async () => {
    const { chamadas, resultado } = rodar({ whatsapp: null });
    await resultado;
    const filtros = gravou(chamadas, "notificacoes", "in").map((c) => c.args);
    expect(filtros).toContainEqual(["canal", ["email"]]);
    expect(filtros).not.toContainEqual(["canal", ["whatsapp"]]);
  });

  it("sem_nenhum_canal_ligado_nem_lista_o_lote", async () => {
    const { chamadas, resultado } = rodar({ whatsapp: null, email: null });
    expect(await resultado).toMatchObject({ enviadas: 0, falhas: 0 });
    expect(gravou(chamadas, "notificacoes", "limit")).toHaveLength(0);
  });

  // I2: reenviar não pode mandar lixo
  it("linha_sem_destino_vira_sem_destino_e_o_provedor_nao_e_chamado", async () => {
    const whatsapp = canalQue({ ok: true, idExterno: "W1" });
    const { chamadas, resultado } = rodar({ whatsapp, linhas: [linha({ destino: null })] });
    await resultado;
    expect(whatsapp.enviar).not.toHaveBeenCalled();
    expect(atualizacoes(chamadas)).toContainEqual(
      expect.objectContaining({ status: "sem_destino" }),
    );
  });

  it("cobranca_sem_link_falha_com_sem_link_e_nao_envia", async () => {
    const whatsapp = canalQue({ ok: true, idExterno: "W1" });
    const { chamadas, resultado } = rodar({
      whatsapp,
      cobranca: { status: "pendente", invoice_url: null },
    });
    expect(await resultado).toMatchObject({ falhas: 1, enviadas: 0 });
    expect(whatsapp.enviar).not.toHaveBeenCalled();
    expect(atualizacoes(chamadas)).toContainEqual(
      expect.objectContaining({ status: "falhou", erro: "sem link" }),
    );
  });

  it("link_que_surgiu_depois_refaz_o_texto_com_o_modelo_e_o_link_atual", async () => {
    const whatsapp = canalQue({ ok: true, idExterno: "W1" });
    const { chamadas, resultado } = rodar({
      whatsapp,
      linhas: [linha({ texto: "Pague: ", variaveis: { nome: "Ana", link_regularizacao: "" } })],
      cobranca: { status: "pendente", invoice_url: "https://novo/x" },
      modelo: { body: "Pague: {{link_regularizacao}}" },
    });
    await resultado;
    expect(whatsapp.enviar).toHaveBeenCalledWith(
      expect.objectContaining({
        texto: "Pague: https://novo/x",
        variaveis: { nome: "Ana", link_regularizacao: "https://novo/x" },
      }),
    );
    // o texto refeito também fica gravado na linha
    expect(atualizacoes(chamadas)).toContainEqual(
      expect.objectContaining({ status: "enviando", texto: "Pague: https://novo/x" }),
    );
  });

  it("link_que_surgiu_mas_sem_modelo_para_refazer_o_texto_falha_sem_enviar", async () => {
    const whatsapp = canalQue({ ok: true, idExterno: "W1" });
    const { chamadas, resultado } = rodar({
      whatsapp,
      linhas: [linha({ texto: "Pague: ", variaveis: { nome: "Ana", link_regularizacao: "" } })],
      cobranca: { status: "pendente", invoice_url: "https://novo/x" },
      modelo: null,
    });
    await resultado;
    expect(whatsapp.enviar).not.toHaveBeenCalled();
    expect(atualizacoes(chamadas)).toContainEqual(expect.objectContaining({ status: "falhou" }));
  });

  it("texto_que_ja_tem_link_nao_consulta_o_modelo", async () => {
    const { chamadas, resultado } = rodar();
    await resultado;
    expect(chamadas.filter((c) => c.tabela === "whatsapp_templates")).toHaveLength(0);
  });

  // M1 (reclassificado como Important): leitura da cobrança nunca "falha aberta"
  it("erro_ao_ler_a_cobranca_adia_e_nao_envia", async () => {
    const whatsapp = canalQue({ ok: true, idExterno: "W1" });
    const { chamadas, resultado } = rodar({ whatsapp, erroCobranca: { message: "db fora" } });
    expect(await resultado).toMatchObject({ adiadas: 1, enviadas: 0 });
    expect(whatsapp.enviar).not.toHaveBeenCalled();
    expect(atualizacoes(chamadas).filter((u) => u["status"] === "enviando")).toHaveLength(0);
  });

  it("cobranca_que_nao_existe_mais_cancela_o_aviso", async () => {
    const whatsapp = canalQue({ ok: true, idExterno: "W1" });
    const { chamadas, resultado } = rodar({ whatsapp, semCobranca: true });
    expect(await resultado).toMatchObject({ canceladas: 1, enviadas: 0 });
    expect(whatsapp.enviar).not.toHaveBeenCalled();
    expect(atualizacoes(chamadas)).toContainEqual(expect.objectContaining({ status: "cancelada" }));
  });
});
