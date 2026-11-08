import { describe, expect, it } from "vitest";
import { assinaturaDoConjunto, noAr, novoAnuncioSchema, proximoIndice, situacaoAnuncio } from "./anuncios";

const base = { titulo: "Camisa nova", texto: "Já chegou a camisa oficial da equipe.", publico: "todos" as const };

describe("novoAnuncioSchema", () => {
  it("aceita só título e texto", () => {
    const r = novoAnuncioSchema.parse(base);
    expect(r).toMatchObject({ imagem_url: null, link_url: null, rotulo_link: null, ordem: 0 });
  });
  it("aceita link com botão e imagem https", () => {
    const r = novoAnuncioSchema.parse({ ...base, link_url: "https://wa.me/5511999999999", rotulo_link: "Quero a minha", imagem_url: "https://exemplo.com/a.png" });
    expect(r.link_url).toBe("https://wa.me/5511999999999");
  });
  it.each(["javascript:alert(1)", "data:text/html,<script>", "http://exemplo.com", "ftp://x.com", "https://a b.com", "exemplo.com"])(
    "recusa endereço perigoso ou sem https: %s",
    (url) => {
      expect(novoAnuncioSchema.safeParse({ ...base, link_url: url, rotulo_link: "Ver" }).success).toBe(false);
      expect(novoAnuncioSchema.safeParse({ ...base, imagem_url: url }).success).toBe(false);
    },
  );
  it("link exige botão e botão exige link", () => {
    expect(novoAnuncioSchema.safeParse({ ...base, link_url: "https://x.com" }).success).toBe(false);
    expect(novoAnuncioSchema.safeParse({ ...base, rotulo_link: "Ver" }).success).toBe(false);
  });
  it("limites de tamanho e período", () => {
    expect(novoAnuncioSchema.safeParse({ ...base, titulo: "ab" }).success).toBe(false);
    expect(novoAnuncioSchema.safeParse({ ...base, texto: "x".repeat(241) }).success).toBe(false);
    expect(novoAnuncioSchema.safeParse({ ...base, inicio: "2026-12-10T10:00:00Z", fim: "2026-12-01T10:00:00Z" }).success).toBe(false);
    expect(novoAnuncioSchema.safeParse({ ...base, publico: "visitante" }).success).toBe(false);
  });
});

describe("no ar e situação", () => {
  const agora = new Date("2026-11-08T15:00:00Z");
  it("ativo sem período está no ar", () => expect(noAr({ ativo: true, inicio: null, fim: null }, agora)).toBe(true));
  it("pausado, agendado e encerrado não estão", () => {
    expect(situacaoAnuncio({ ativo: false, inicio: null, fim: null }, agora)).toBe("pausado");
    expect(situacaoAnuncio({ ativo: true, inicio: "2026-11-09T00:00:00Z", fim: null }, agora)).toBe("agendado");
    expect(situacaoAnuncio({ ativo: true, inicio: null, fim: "2026-11-07T00:00:00Z" }, agora)).toBe("encerrado");
    expect(noAr({ ativo: true, inicio: "2026-11-09T00:00:00Z", fim: null }, agora)).toBe(false);
  });
  it("dentro do período", () => expect(situacaoAnuncio({ ativo: true, inicio: "2026-11-01T00:00:00Z", fim: "2026-11-30T00:00:00Z" }, agora)).toBe("no_ar"));
});

describe("rodízio e fechamento", () => {
  it("volta ao primeiro", () => {
    expect(proximoIndice(0, 3)).toBe(1);
    expect(proximoIndice(2, 3)).toBe(0);
    expect(proximoIndice(0, 0)).toBe(0);
  });
  it("assinatura não depende da ordem; anúncio novo muda a assinatura", () => {
    expect(assinaturaDoConjunto(["b", "a"])).toBe(assinaturaDoConjunto(["a", "b"]));
    expect(assinaturaDoConjunto(["a", "b", "c"])).not.toBe(assinaturaDoConjunto(["a", "b"]));
  });
});
