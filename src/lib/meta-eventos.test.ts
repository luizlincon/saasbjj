import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import {
  eventoAindaValeNoMeta,
  fbcDeFbclid,
  idDoEvento,
  limparRastreio,
  montarEventoDaApi,
  normalizarEmail,
  normalizarNome,
  normalizarTelefone,
  primeiroEUltimoNome,
} from "./meta-eventos";

const falsoHash = (v: string) => `h(${v})`;

describe("normalização (o que o Meta exige antes do hash)", () => {
  it("e-mail: minúsculo, sem espaço; inválido vira nulo", () => {
    expect(normalizarEmail("  Joao@Exemplo.COM ")).toBe("joao@exemplo.com");
    expect(normalizarEmail("sem-arroba")).toBeNull();
    expect(normalizarEmail(null)).toBeNull();
  });

  it("telefone: só dígitos com DDI 55; fora do padrão vira nulo", () => {
    expect(normalizarTelefone("(61) 98888-0000")).toBe("5561988880000");
    expect(normalizarTelefone("+55 61 98888-0000")).toBe("5561988880000");
    expect(normalizarTelefone("6133334444")).toBe("556133334444");
    expect(normalizarTelefone("123")).toBeNull();
  });

  it("nome: minúsculo e sem acento; primeiro e último", () => {
    expect(normalizarNome("  JOÃO  da Silva-Pereira ")).toBe("joao da silva-pereira");
    expect(primeiroEUltimoNome("Maria Aparecida de Souza")).toEqual({ fn: "maria", ln: "souza" });
    expect(primeiroEUltimoNome("Pelé")).toEqual({ fn: "pele", ln: null });
    expect(primeiroEUltimoNome("")).toEqual({ fn: null, ln: null });
  });
});

describe("ids e fbc", () => {
  it("o id do evento é determinístico (igual no navegador e no servidor)", () => {
    expect(idDoEvento("Purchase", "abc-123")).toBe("purchase:abc-123");
    expect(idDoEvento("Lead", "x")).toBe(idDoEvento("Lead", "x"));
  });

  it("fbc vem do fbclid; fbclid ruim não vira nada", () => {
    expect(fbcDeFbclid("IwAR0abcdefgh", 1_700_000_000_000)).toBe("fb.1.1700000000000.IwAR0abcdefgh");
    expect(fbcDeFbclid("curto", 1)).toBeNull();
    expect(fbcDeFbclid("<script>alert(1)</script>", 1)).toBeNull();
    expect(fbcDeFbclid(null, 1)).toBeNull();
  });
});

describe("limparRastreio: o navegador é território hostil", () => {
  it("aceita o formato certo e descarta o resto", () => {
    const r = limparRastreio({
      eventId: "lead:11111111-2222-3333-4444-555555555555",
      fbp: "fb.1.1700000000000.1234567890",
      fbc: "fb.1.1700000000000.IwAR0abcdefgh",
      url: "https://progressivebjj.com.br/matricula?utm_source=facebook#x",
      utm_source: "facebook",
      utm_campaign: "  matricula_janeiro  ",
      utm_medium: "x".repeat(500),
      lixo: "isso some",
    });
    expect(r).toMatchObject({
      eventId: "lead:11111111-2222-3333-4444-555555555555",
      fbp: "fb.1.1700000000000.1234567890",
      fbc: "fb.1.1700000000000.IwAR0abcdefgh",
      url: "https://progressivebjj.com.br/matricula?utm_source=facebook",
      utm_source: "facebook",
      utm_campaign: "matricula_janeiro",
    });
    expect(r.utm_medium).toHaveLength(120);
    expect(r).not.toHaveProperty("lixo");
  });

  it("formato inválido não passa (id, fbp, fbc, url)", () => {
    expect(limparRastreio({ eventId: "<x>", fbp: "qualquer", fbc: "fb.1.1.x", url: "javascript:alert(1)" })).toEqual({});
    expect(limparRastreio(null)).toEqual({});
    expect(limparRastreio("texto")).toEqual({});
  });
});

describe("montarEventoDaApi", () => {
  const base = {
    nome: "Purchase" as const,
    eventId: "purchase:e1",
    tempo: 1_700_000_000.9,
    url: "https://progressivebjj.com.br/matricula",
    pessoa: { email: " Ana@Exemplo.com ", telefone: "(61) 98888-0000", nome: "Ana Paula Reis", idExterno: "s1" },
    contexto: { ip: "189.6.20.128", userAgent: "Mozilla", fbp: "fb.1.1.1", fbc: undefined },
    valor: 149.9,
    extras: { content_name: "1ª mensalidade" },
  };

  it("manda dado pessoal só com hash e no formato do Meta", () => {
    const e = montarEventoDaApi(base, falsoHash) as any;
    expect(e).toMatchObject({ event_name: "Purchase", event_time: 1_700_000_000, event_id: "purchase:e1", action_source: "website", event_source_url: base.url });
    expect(e.user_data).toMatchObject({
      em: ["h(ana@exemplo.com)"],
      ph: ["h(5561988880000)"],
      fn: ["h(ana)"],
      ln: ["h(reis)"],
      external_id: ["h(s1)"],
      country: ["h(br)"],
      client_ip_address: "189.6.20.128",
      fbp: "fb.1.1.1",
    });
    // Com um hash de verdade, nenhum dado pessoal em claro aparece no corpo.
    const real = JSON.stringify(montarEventoDaApi(base, (v) => createHash("sha256").update(v).digest("hex")));
    expect(real).not.toMatch(/ana@exemplo|98888|Ana Paula|reis/i);
    expect(e.custom_data).toEqual({ content_name: "1ª mensalidade", value: 149.9, currency: "BRL" });
  });

  it("campo sem dado é omitido, e sem valor não há custom_data de valor", () => {
    const e = montarEventoDaApi({ ...base, valor: undefined, extras: undefined, pessoa: { telefone: "lixo" }, contexto: {} }, falsoHash) as any;
    expect(e.user_data).toEqual({ country: ["h(br)"] });
    expect(e).not.toHaveProperty("custom_data");
  });
});

describe("eventoAindaValeNoMeta", () => {
  it("recusa evento com mais de ~7 dias", () => {
    const agora = Date.UTC(2026, 11, 10);
    expect(eventoAindaValeNoMeta(agora / 1000 - 3600, agora)).toBe(true);
    expect(eventoAindaValeNoMeta(agora / 1000 - 8 * 86400, agora)).toBe(false);
  });
});
