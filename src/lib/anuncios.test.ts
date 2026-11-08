import { describe, expect, it } from "vitest";
import { assinaturaDoConjunto, dimensoesAlvo, imagemValida, LIMITE_IMAGEM, noAr, novoAnuncioSchema, proximoIndice, situacaoAnuncio } from "./anuncios";

const base = { titulo: "Camisa nova", texto: "Já chegou a camisa oficial da equipe.", publico: "todos" as const };

describe("novoAnuncioSchema", () => {
  it("aceita só título e texto", () => {
    const r = novoAnuncioSchema.parse(base);
    expect(r).toMatchObject({ imagem_data: null, link_url: null, rotulo_link: null, ordem: 0 });
  });
  it("aceita link com botão e imagem enviada (JPEG)", () => {
    const r = novoAnuncioSchema.parse({ ...base, link_url: "https://wa.me/5511999999999", rotulo_link: "Quero a minha", imagem_data: "data:image/jpeg;base64,/9j/4AAQ" });
    expect(r.link_url).toBe("https://wa.me/5511999999999");
    expect(r.imagem_data).toBe("data:image/jpeg;base64,/9j/4AAQ");
  });
  it("recusa imagem que não é JPEG gerado pelo sistema (link, svg, png, texto)", () => {
    for (const v of ["https://exemplo.com/a.png", "data:image/svg+xml;base64,PHN2Zz4=", "data:image/png;base64,AAAA", "data:image/jpeg;base64,<script>", "data:image/jpeg;base64," + "A".repeat(LIMITE_IMAGEM)]) {
      expect(novoAnuncioSchema.safeParse({ ...base, imagem_data: v }).success).toBe(false);
    }
  });
  it.each(["javascript:alert(1)", "data:text/html,<script>", "http://exemplo.com", "ftp://x.com", "https://a b.com", "exemplo.com"])(
    "recusa endereço perigoso ou sem https: %s",
    (url) => {
      expect(novoAnuncioSchema.safeParse({ ...base, link_url: url, rotulo_link: "Ver" }).success).toBe(false);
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

describe("imagem enviada", () => {
  it("valida o formato", () => {
    expect(imagemValida("data:image/jpeg;base64,/9j/4AAQSkZJRg==")).toBe(true);
    expect(imagemValida("data:image/gif;base64,R0lGOD")).toBe(false);
    expect(imagemValida(null)).toBe(false);
  });
  it("mantém a proporção, limita o lado maior e nunca amplia", () => {
    expect(dimensoesAlvo(4000, 3000)).toEqual({ w: 900, h: 675 });
    expect(dimensoesAlvo(3000, 4000)).toEqual({ w: 675, h: 900 });
    expect(dimensoesAlvo(400, 300)).toEqual({ w: 400, h: 300 });
    expect(dimensoesAlvo(0, 10)).toEqual({ w: 0, h: 0 });
    expect(dimensoesAlvo(10000, 1)).toEqual({ w: 900, h: 1 });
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

import { avaliarDimensoesImagem } from "./anuncios";

describe("avaliarDimensoesImagem", () => {
  it("quadrada e grande: sem aviso", () => expect(avaliarDimensoesImagem(800, 800)).toEqual({ erro: null, avisos: [] }));
  it("minúscula é recusada", () => expect(avaliarDimensoesImagem(80, 400).erro).toMatch(/pequena demais/));
  it("pequena avisa que pode ficar borrada", () => expect(avaliarDimensoesImagem(300, 300).avisos[0]).toMatch(/borrada/));
  it("retangular avisa do corte", () => {
    expect(avaliarDimensoesImagem(1600, 900).avisos.join(" ")).toMatch(/cortados/);
    expect(avaliarDimensoesImagem(900, 1600).avisos.join(" ")).toMatch(/cortados/);
  });
  it("quase quadrada não avisa; tamanho ilegível dá erro", () => {
    expect(avaliarDimensoesImagem(1000, 950).avisos).toEqual([]);
    expect(avaliarDimensoesImagem(0, 0).erro).not.toBeNull();
  });
});
