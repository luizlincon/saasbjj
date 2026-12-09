import { describe, expect, it } from "vitest";
import { capturarOrigem, lerCookie, novoIdDeEvento, paginaTemPixel } from "./rastreio";

const loja = () => {
  const m = new Map<string, string>();
  return {
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => void m.set(k, v),
    removeItem: (k: string) => void m.delete(k),
    m,
  };
};

describe("paginaTemPixel", () => {
  it("só nas páginas públicas; área logada e administração ficam de fora", () => {
    for (const ok of ["/", "/matricula", "/aula-experimental", "/loja", "/loja/camiseta", "/cartaz-matricula"]) expect(paginaTemPixel(ok)).toBe(true);
    for (const nao of ["/painel", "/alunos/123", "/afiliados", "/auth", "/terminal", "/matriculas-do-mes", "/lojaxyz"]) expect(paginaTemPixel(nao)).toBe(false);
  });
});

describe("capturarOrigem", () => {
  const AGORA = 1_700_000_000_000;

  it("guarda UTM e o clique do anúncio (fbclid vira fbc)", () => {
    const l = loja();
    capturarOrigem("https://x.com.br/?utm_source=facebook&utm_campaign=jan&fbclid=IwAR0abcdefgh", AGORA, l);
    const g = JSON.parse(l.m.get("progressive:rastreio")!);
    expect(g).toMatchObject({ utm_source: "facebook", utm_campaign: "jan", fbc: `fb.1.${AGORA}.IwAR0abcdefgh` });
    expect(g.ate).toBe(AGORA + 90 * 24 * 3_600_000);
  });

  it("visita sem parâmetro NÃO apaga a origem guardada; parâmetro novo substitui", () => {
    const l = loja();
    capturarOrigem("https://x.com.br/?utm_source=facebook", AGORA, l);
    capturarOrigem("https://x.com.br/matricula", AGORA + 1000, l);
    expect(JSON.parse(l.m.get("progressive:rastreio")!).utm_source).toBe("facebook");
    capturarOrigem("https://x.com.br/?utm_source=google", AGORA + 2000, l);
    expect(JSON.parse(l.m.get("progressive:rastreio")!).utm_source).toBe("google");
  });

  it("URL inválida ou sem armazenamento não lança", () => {
    expect(() => capturarOrigem("não é url", AGORA, loja())).not.toThrow();
    expect(() => capturarOrigem("https://x.com.br/?utm_source=a", AGORA, null)).not.toThrow();
  });
});

describe("cookies e ids", () => {
  it("lê o cookie pelo nome", () => {
    expect(lerCookie("_fbp", "a=1; _fbp=fb.1.2.3; b=2")).toBe("fb.1.2.3");
    expect(lerCookie("_fbc", "a=1")).toBeUndefined();
  });

  it("id novo do evento tem o nome e é aceito pelo servidor", () => {
    const id = novoIdDeEvento("Lead", () => "11111111-2222-3333-4444-555555555555");
    expect(id).toBe("lead:11111111-2222-3333-4444-555555555555");
    expect(id).toMatch(/^[A-Za-z0-9:_-]{8,80}$/);
  });
});
