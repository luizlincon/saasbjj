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

import { avaliarBanner, avaliarBannerCelular, avaliarDimensoesImagem, avaliarGif, avaliarVideo, LIMITES_MIDIA, midiaValida } from "./anuncios";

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

describe("mídia animada (GIF e vídeo)", () => {
  const capa = "data:image/jpeg;base64,/9j/4AAQ";
  const base = { titulo: "Trailer da graduação", texto: "Veja como foi a última graduação da equipe.", publico: "todos" as const };
  it("aceita vídeo e GIF com capa", () => {
    expect(novoAnuncioSchema.safeParse({ ...base, imagem_data: capa, midia_tipo: "video", midia_data: "data:video/mp4;base64,AAAA" }).success).toBe(true);
    expect(novoAnuncioSchema.safeParse({ ...base, imagem_data: capa, midia_tipo: "gif", midia_data: "data:image/gif;base64,R0lGODlh" }).success).toBe(true);
  });
  it("recusa mídia sem capa, sem tipo, de tipo trocado ou de formato não permitido", () => {
    expect(novoAnuncioSchema.safeParse({ ...base, midia_tipo: "video", midia_data: "data:video/mp4;base64,AAAA" }).success).toBe(false);
    expect(novoAnuncioSchema.safeParse({ ...base, imagem_data: capa, midia_data: "data:video/mp4;base64,AAAA" }).success).toBe(false);
    expect(novoAnuncioSchema.safeParse({ ...base, imagem_data: capa, midia_tipo: "gif", midia_data: "data:video/mp4;base64,AAAA" }).success).toBe(false);
    expect(novoAnuncioSchema.safeParse({ ...base, imagem_data: capa, midia_tipo: "video", midia_data: "data:video/quicktime;base64,AAAA" }).success).toBe(false);
    expect(novoAnuncioSchema.safeParse({ ...base, imagem_data: capa, midia_tipo: "video", midia_data: "data:text/html;base64,PHNjcmlwdD4=" }).success).toBe(false);
  });
  it("midiaValida confere tipo, formato e tamanho", () => {
    expect(midiaValida("video", "data:video/webm;base64,AAAA")).toBe(true);
    expect(midiaValida("gif", "data:video/webm;base64,AAAA")).toBe(false);
    expect(midiaValida("video", "data:video/mp4;base64," + "A".repeat(LIMITES_MIDIA.dataUrlMax))).toBe(false);
  });
  it("vídeo: peso, duração e tamanho", () => {
    const ok = { bytes: 3 * 1024 * 1024, duracao: 10, w: 1280, h: 720 };
    expect(avaliarVideo(ok)).toEqual({ erro: null, avisos: [] });
    expect(avaliarVideo({ ...ok, bytes: 6 * 1024 * 1024 }).erro).toMatch(/máximo é 5,0 MB/);
    expect(avaliarVideo({ ...ok, duracao: 40 }).erro).toMatch(/40 segundos/);
    expect(avaliarVideo({ ...ok, duracao: 0.2 }).erro).toMatch(/curto demais/);
    expect(avaliarVideo({ ...ok, w: 100, h: 90 }).erro).toMatch(/pequeno demais/);
    expect(avaliarVideo({ ...ok, w: 720, h: 1280 }).avisos[0]).toMatch(/16:9/);
  });
  it("GIF: peso e tamanho", () => {
    expect(avaliarGif({ bytes: 1_000_000, w: 640, h: 360 })).toEqual({ erro: null, avisos: [] });
    expect(avaliarGif({ bytes: 3 * 1024 * 1024, w: 640, h: 360 }).erro).toMatch(/máximo é 2,5 MB/);
    expect(avaliarGif({ bytes: 1000, w: 50, h: 50 }).erro).toMatch(/pequeno demais/);
  });
});

describe("banner completo (imagem com o texto dentro)", () => {
  const img = "data:image/jpeg;base64,/9j/4AAQ";
  const base = { titulo: "Campanha Dare to be great", formato: "banner" as const, publico: "todos" as const };
  it("não exige texto nem botão; exige imagem", () => {
    expect(novoAnuncioSchema.safeParse({ ...base, imagem_data: img }).success).toBe(true);
    expect(novoAnuncioSchema.safeParse({ ...base }).success).toBe(false);
  });
  it("no banner a imagem inteira é o link: não precisa de texto de botão", () => {
    expect(novoAnuncioSchema.safeParse({ ...base, imagem_data: img, link_url: "https://wa.me/5511999999999" }).success).toBe(true);
    expect(novoAnuncioSchema.safeParse({ titulo: "Camisa", texto: "Texto normal aqui", publico: "todos", link_url: "https://x.com" }).success).toBe(false);
  });
  it("versão de celular só no banner", () => {
    expect(novoAnuncioSchema.safeParse({ ...base, imagem_data: img, imagem_celular_data: img }).success).toBe(true);
    expect(novoAnuncioSchema.safeParse({ titulo: "Camisa", texto: "Texto normal aqui", publico: "todos", imagem_celular_data: img }).success).toBe(false);
  });
  it("formato padrão continua exigindo texto e limite menor de imagem", () => {
    expect(novoAnuncioSchema.safeParse({ titulo: "Camisa", texto: "", publico: "todos" }).success).toBe(false);
    expect(novoAnuncioSchema.safeParse({ titulo: "Camisa", texto: "Texto normal aqui", publico: "todos", imagem_data: "data:image/jpeg;base64," + "A".repeat(250_000) }).success).toBe(false);
    expect(novoAnuncioSchema.safeParse({ ...base, imagem_data: "data:image/jpeg;base64," + "A".repeat(250_000) }).success).toBe(true);
  });
  it("avaliarBanner: estreito é recusado; quadrado e pequeno avisam", () => {
    expect(avaliarBanner(1600, 220)).toEqual({ erro: null, avisos: [] });
    expect(avaliarBanner(697, 96).avisos.join(" ")).toMatch(/borrada/);
    expect(avaliarBanner(400, 60).erro).toMatch(/estreito demais/);
    expect(avaliarBanner(1200, 1000).avisos.join(" ")).toMatch(/quase quadrada/);
    expect(avaliarBanner(6000, 300).avisos.join(" ")).toMatch(/muito fina/);
  });
  it("avaliarBannerCelular", () => {
    expect(avaliarBannerCelular(800, 400)).toEqual({ erro: null, avisos: [] });
    expect(avaliarBannerCelular(200, 100).erro).toMatch(/pequena demais/);
    expect(avaliarBannerCelular(1600, 220).avisos[0]).toMatch(/mais alta/);
  });
});
