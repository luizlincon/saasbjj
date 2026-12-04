import { afterEach, describe, expect, it, vi } from "vitest";
import type { MensagemEnvio } from "@/lib/avisos/tipos";
import { classificarHttp } from "./http.server";
import { criarEvolution } from "./evolution.server";
import { criarMeta } from "./meta.server";
import { criarResend } from "./resend.server";
import { canalEmail, canalWhatsApp, estadoProvedores } from "./escolher-canais.server";

afterEach(() => vi.restoreAllMocks());

/** `fetch` falso: devolve a resposta dada e registra a requisição. Nenhum teste acessa a rede. */
function fakeFetch(resposta: Response | Error) {
  const chamadas: Array<{ url: string; init: RequestInit }> = [];
  const fetchFn = (async (url: string, init: RequestInit) => {
    chamadas.push({ url: String(url), init });
    if (resposta instanceof Error) throw resposta;
    return resposta.clone();
  }) as unknown as typeof fetch;
  return { fetchFn, chamadas };
}
const json = (status: number, corpo: unknown) => new Response(JSON.stringify(corpo), { status });
const corpoEnviado = (c: { init: RequestInit }) => JSON.parse(String(c.init.body));

const zap: MensagemEnvio = {
  canal: "whatsapp",
  destino: "5511999998888",
  texto: "oi",
  templateKey: "atraso",
  variaveis: {
    nome: "Ana",
    aluno: "Ana Souza",
    dias_atraso: "2",
    link_regularizacao: "https://x/y",
  },
};
const mail: MensagemEnvio = {
  canal: "email",
  destino: "ana@exemplo.com",
  assunto: "Mensalidade em atraso",
  texto: "texto",
  templateKey: "atraso",
  variaveis: {},
};

describe("classificarHttp", () => {
  it.each([[400], [401], [403], [404], [422]])("%i_e_permanente", (s) => {
    expect(classificarHttp(s).permanente).toBe(true);
  });
  it.each([[408], [429], [500], [502], [503]])("%i_e_transitorio", (s) => {
    expect(classificarHttp(s).permanente).toBe(false);
  });
});

describe("criarEvolution", () => {
  const cfg = { url: "https://evo.test/", apiKey: "k", instance: "inst" };

  it("envia_texto_e_devolve_o_id", async () => {
    const { fetchFn, chamadas } = fakeFetch(json(201, { key: { id: "ID1" } }));
    const r = await criarEvolution(cfg, fetchFn).enviar(zap);
    expect(r).toEqual({ ok: true, idExterno: "ID1" });
    expect(chamadas[0]?.url).toBe("https://evo.test/message/sendText/inst");
    expect(chamadas[0]?.init.method).toBe("POST");
    expect((chamadas[0]?.init.headers as Record<string, string>)["apikey"]).toBe("k");
    expect(corpoEnviado(chamadas[0]!)).toEqual({ number: "5511999998888", text: "oi" });
  });

  // 2xx sem id: o provedor pode ter aceitado a mensagem. Repetir duplicaria para o cliente (até 4 vezes),
  // então é falha PERMANENTE: aparece em /avisos para uma pessoa conferir, nunca é retentada sozinha.
  it("200_sem_id_nao_e_repetido_para_nao_duplicar_a_mensagem", async () => {
    const { fetchFn } = fakeFetch(json(200, { error: "instance disconnected" }));
    const r = await criarEvolution(cfg, fetchFn).enviar(zap);
    expect(r.ok).toBe(false);
    expect(r.permanente).toBe(true);
  });

  it("2xx_com_corpo_que_nao_e_json_tambem_nao_e_repetido", async () => {
    const { fetchFn } = fakeFetch(new Response("<html>bad gateway</html>", { status: 200 }));
    const r = await criarEvolution(cfg, fetchFn).enviar(zap);
    expect(r).toMatchObject({ ok: false, permanente: true });
  });

  it("400_e_permanente_e_500_e_transitorio", async () => {
    const a = await criarEvolution(
      cfg,
      fakeFetch(json(400, { message: "bad number" })).fetchFn,
    ).enviar(zap);
    const b = await criarEvolution(cfg, fakeFetch(json(500, {})).fetchFn).enviar(zap);
    expect(a).toMatchObject({ ok: false, permanente: true });
    expect(b).toMatchObject({ ok: false, permanente: false });
  });

  it("guarda_o_motivo_que_a_evolution_devolveu_no_erro", async () => {
    const conexao = await criarEvolution(cfg, fakeFetch(json(500, { status: 500, error: "Internal Server Error", response: { message: ["Connection Closed"] } })).fetchFn).enviar(zap);
    expect(conexao.erro).toBe("HTTP 500: Connection Closed");
    const semZap = await criarEvolution(cfg, fakeFetch(json(400, { status: 400, error: "Bad Request", response: { message: [{ jid: "5511@s.whatsapp.net", exists: false, number: "5511" }] } })).fetchFn).enviar(zap);
    expect(semZap).toMatchObject({ permanente: true, erro: "HTTP 400: número sem WhatsApp" });
    expect((await criarEvolution(cfg, fakeFetch(json(500, {})).fetchFn).enviar(zap)).erro).toBe("HTTP 500");
  });

  it("disponivel_so_trava_quando_o_whatsapp_esta_desconectado_ou_pareando", async () => {
    const estado = (state: string | null) => criarEvolution(cfg, fakeFetch(state ? json(200, { instance: { instanceName: "inst", state } }) : json(500, {})).fetchFn).disponivel!();
    expect(await estado("open")).toBe(true);
    expect(await estado("close")).toBe(false);
    expect(await estado("connecting")).toBe(false);
    expect(await estado(null)).toBe(true); // não deu para perguntar: tenta enviar
  });

  it("rede_que_falha_ou_estoura_e_transitorio", async () => {
    const { fetchFn } = fakeFetch(new Error("timeout"));
    const r = await criarEvolution(cfg, fetchFn).enviar(zap);
    expect(r).toMatchObject({ ok: false, permanente: false });
    expect(r.erro).toContain("timeout");
  });
});

describe("criarMeta", () => {
  const cfg = { phoneNumberId: "PNID", token: "tok", modelos: { atraso: "atraso_v1" } };

  it("envia_modelo_com_parametros_na_ordem_certa", async () => {
    const { fetchFn, chamadas } = fakeFetch(json(200, { messages: [{ id: "wamid.1" }] }));
    const r = await criarMeta(cfg, fetchFn).enviar(zap);
    expect(r).toEqual({ ok: true, idExterno: "wamid.1" });
    expect(chamadas[0]?.url).toBe("https://graph.facebook.com/v21.0/PNID/messages");
    expect((chamadas[0]?.init.headers as Record<string, string>)["Authorization"]).toBe(
      "Bearer tok",
    );
    expect(corpoEnviado(chamadas[0]!)).toEqual({
      messaging_product: "whatsapp",
      to: "5511999998888",
      type: "template",
      template: {
        name: "atraso_v1",
        language: { code: "pt_BR" },
        components: [
          {
            type: "body",
            parameters: [
              { type: "text", text: "Ana" },
              { type: "text", text: "Ana Souza" },
              { type: "text", text: "2" },
              { type: "text", text: "https://x/y" },
            ],
          },
        ],
      },
    });
  });

  it("sem_modelo_aprovado_falha_de_vez_sem_chamar_a_rede", async () => {
    const { fetchFn, chamadas } = fakeFetch(json(200, {}));
    const r = await criarMeta(cfg, fetchFn).enviar({ ...zap, templateKey: "lembrete_vespera" });
    expect(r).toEqual({
      ok: false,
      permanente: true,
      erro: "sem modelo aprovado para lembrete_vespera",
    });
    expect(chamadas).toHaveLength(0);
  });

  it("variavel_obrigatoria_ausente_falha_de_vez_sem_chamar_a_rede", async () => {
    const { fetchFn, chamadas } = fakeFetch(json(200, {}));
    const { link_regularizacao: _removida, ...semLink } = zap.variaveis;
    const r = await criarMeta(cfg, fetchFn).enviar({ ...zap, variaveis: semLink });
    expect(r).toMatchObject({ ok: false, permanente: true });
    expect(r.erro).toContain("link_regularizacao");
    expect(chamadas).toHaveLength(0);
  });

  it("200_sem_messages_nao_e_repetido_para_nao_duplicar_a_mensagem", async () => {
    const { fetchFn } = fakeFetch(json(200, { error: { message: "x" } }));
    expect(await criarMeta(cfg, fetchFn).enviar(zap)).toMatchObject({
      ok: false,
      permanente: true,
    });
  });

  it("401_e_permanente", async () => {
    const { fetchFn } = fakeFetch(json(401, { error: { message: "token" } }));
    expect(await criarMeta(cfg, fetchFn).enviar(zap)).toMatchObject({
      ok: false,
      permanente: true,
    });
  });
});

describe("criarResend", () => {
  const cfg = { apiKey: "re_x", from: "Progressive <avisos@progressivebjj.com.br>" };

  it("envia_email_e_devolve_o_id", async () => {
    const { fetchFn, chamadas } = fakeFetch(json(200, { id: "em1" }));
    const r = await criarResend(cfg, fetchFn).enviar(mail);
    expect(r).toEqual({ ok: true, idExterno: "em1" });
    expect(chamadas[0]?.url).toBe("https://api.resend.com/emails");
    expect((chamadas[0]?.init.headers as Record<string, string>)["Authorization"]).toBe(
      "Bearer re_x",
    );
    const corpo = corpoEnviado(chamadas[0]!);
    expect(corpo).toMatchObject({
      from: cfg.from,
      to: ["ana@exemplo.com"],
      subject: "Mensalidade em atraso",
      text: "texto",
    });
    // Versão HTML com a marca, além do texto de reserva.
    expect(String(corpo["html"])).toContain("PROGRESSIVE");
    expect(String(corpo["html"])).toContain("texto");
  });

  it("sem_assunto_usa_um_padrao", async () => {
    const { fetchFn, chamadas } = fakeFetch(json(200, { id: "em1" }));
    await criarResend(cfg, fetchFn).enviar({ ...mail, assunto: undefined });
    expect(corpoEnviado(chamadas[0]!).subject).toBe("Aviso");
  });

  it("200_sem_id_nao_e_repetido_e_422_e_permanente", async () => {
    const a = await criarResend(cfg, fakeFetch(json(200, {})).fetchFn).enviar(mail);
    const b = await criarResend(cfg, fakeFetch(json(422, { message: "invalid" })).fetchFn).enviar(
      mail,
    );
    expect(a).toMatchObject({ ok: false, permanente: true });
    expect(b).toMatchObject({ ok: false, permanente: true });
  });

  it("manda_a_chave_de_idempotencia_para_um_timeout_repetido_nao_duplicar_o_email", async () => {
    const { fetchFn, chamadas } = fakeFetch(json(200, { id: "em1" }));
    await criarResend(cfg, fetchFn).enviar({ ...mail, idempotencia: "linha-123" });
    expect((chamadas[0]?.init.headers as Record<string, string>)["Idempotency-Key"]).toBe(
      "linha-123",
    );
  });

  it("sem_idempotencia_nao_manda_o_cabecalho", async () => {
    const { fetchFn, chamadas } = fakeFetch(json(200, { id: "em1" }));
    await criarResend(cfg, fetchFn).enviar(mail);
    expect(chamadas[0]?.init.headers as Record<string, string>).not.toHaveProperty(
      "Idempotency-Key",
    );
  });
});

describe("escolher-canais", () => {
  const evolutionOk = {
    WHATSAPP_PROVIDER: "evolution",
    EVOLUTION_URL: "https://evo.test",
    EVOLUTION_API_KEY: "k",
    EVOLUTION_INSTANCE: "inst",
  };

  it("sem_variaveis_tudo_desligado", () => {
    expect(canalWhatsApp({})).toBeNull();
    expect(canalEmail({})).toBeNull();
    expect(estadoProvedores({})).toEqual({ whatsapp: "desligado", email: "desligado" });
  });

  it("evolution_completo_vira_canal", () => {
    expect(canalWhatsApp(evolutionOk)).not.toBeNull();
    expect(estadoProvedores(evolutionOk).whatsapp).toBe("evolution");
  });

  it("evolution_sem_url_e_mal_configurado", () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const { EVOLUTION_URL: _x, ...env } = evolutionOk;
    expect(canalWhatsApp(env)).toBeNull();
    expect(estadoProvedores(env).whatsapp).toBe("mal_configurado");
  });

  it("provedor_desconhecido_e_mal_configurado", () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    expect(canalWhatsApp({ WHATSAPP_PROVIDER: "xyz" })).toBeNull();
    expect(estadoProvedores({ WHATSAPP_PROVIDER: "xyz" }).whatsapp).toBe("mal_configurado");
  });

  it("meta_le_o_modelo_aprovado_de_META_TEMPLATE_chave", async () => {
    const env = {
      WHATSAPP_PROVIDER: "meta",
      META_PHONE_NUMBER_ID: "PNID",
      META_TOKEN: "tok",
      META_TEMPLATE_ATRASO: "atraso_v1",
    };
    const { fetchFn, chamadas } = fakeFetch(json(200, { messages: [{ id: "w1" }] }));
    const canal = canalWhatsApp(env, fetchFn);
    expect(canal).not.toBeNull();
    await canal!.enviar(zap);
    expect(corpoEnviado(chamadas[0]!).template.name).toBe("atraso_v1");
    expect(estadoProvedores(env).whatsapp).toBe("meta");
  });

  it("resend_completo_vira_canal_e_sem_remetente_e_mal_configurado", () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const ok = { EMAIL_PROVIDER: "resend", RESEND_API_KEY: "re_x", EMAIL_FROM: "a@b.com" };
    expect(canalEmail(ok)).not.toBeNull();
    expect(estadoProvedores(ok).email).toBe("resend");
    const { EMAIL_FROM: _y, ...semFrom } = ok;
    expect(canalEmail(semFrom)).toBeNull();
    expect(estadoProvedores(semFrom).email).toBe("mal_configurado");
  });

  it("provedor_explicitamente_desligado_nao_e_erro", () => {
    expect(
      estadoProvedores({ WHATSAPP_PROVIDER: "desligado", EMAIL_PROVIDER: "desligado" }),
    ).toEqual({
      whatsapp: "desligado",
      email: "desligado",
    });
  });
});

describe("PARAMETROS_META cobre todos os tipos de aviso", () => {
  it.each([
    "lembrete_vespera",
    "vencimento",
    "atraso",
    "aviso_professor_atraso",
    "matricula_confirmada",
    "cobranca_avulsa",
    "graduacao",
    "ausencia",
  ] as const)("%s_tem_parametros_do_modelo_meta", async (tipo) => {
    const { PARAMETROS_META } = await import("./meta.server");
    expect(PARAMETROS_META[tipo].length).toBeGreaterThan(0);
  });
});

describe("criarEvolution: idempotência (nova tentativa depois de timeout não duplica a mensagem)", () => {
  const cfg = { url: "https://evo.test", apiKey: "k", instance: "inst" };
  const zapComChave: MensagemEnvio = { ...zap, idempotencia: "linha-123" };

  it("manda_a_chave_de_idempotencia_no_cabecalho", async () => {
    const { fetchFn, chamadas } = fakeFetch(json(201, { key: { id: "ID1" } }));
    await criarEvolution(cfg, fetchFn).enviar(zapComChave);
    expect((chamadas[0]?.init.headers as Record<string, string>)["Idempotency-Key"]).toBe(
      "linha-123",
    );
  });

  it("sem_idempotencia_nao_manda_o_cabecalho", async () => {
    const { fetchFn, chamadas } = fakeFetch(json(201, { key: { id: "ID1" } }));
    await criarEvolution(cfg, fetchFn).enviar(zap);
    expect(chamadas[0]?.init.headers as Record<string, string>).not.toHaveProperty(
      "Idempotency-Key",
    );
  });
});
