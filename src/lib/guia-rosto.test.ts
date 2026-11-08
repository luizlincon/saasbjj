import { describe, expect, it } from "vitest";
import { avaliarRosto, movimento, TEXTO_GUIA, type DeteccaoRosto } from "./guia-rosto";

const W = 720;
const H = 960;
/** Rosto de largura `rel` do quadro, centrado (com deslocamento opcional), com olhos e nariz de frente. */
function rosto(rel = 0.42, dx = 0, dy = 0, pontos: DeteccaoRosto["pontos"] | null = undefined): DeteccaoRosto {
  const l = W * rel;
  const x = W / 2 - l / 2 + dx * W;
  const y = H / 2 - l / 2 + dy * H;
  return {
    caixa: { x, y, largura: l, altura: l * 1.15 },
    pontos:
      pontos === null
        ? undefined
        : pontos ?? { olhoEsquerdo: { x: 0.44, y: 0.45 }, olhoDireito: { x: 0.56, y: 0.45 }, nariz: { x: 0.5, y: 0.52 } },
  };
}

describe("avaliarRosto: o que dizer ao aluno", () => {
  it("rosto bom de frente: libera", () => expect(avaliarRosto([rosto()], W, H)).toMatchObject({ ok: true, codigo: "ok" }));
  it("sem rosto", () => expect(avaliarRosto([], W, H).codigo).toBe("nenhum_rosto"));
  it("duas pessoas", () => expect(avaliarRosto([rosto(), rosto()], W, H).codigo).toBe("varios_rostos"));
  it("longe: aproxime", () => expect(avaliarRosto([rosto(0.2)], W, H).codigo).toBe("aproxime"));
  it("perto demais: afaste", () => expect(avaliarRosto([rosto(0.75)], W, H).codigo).toBe("afaste"));
  it("fora do centro: orienta o lado", () => {
    expect(avaliarRosto([rosto(0.42, 0.2)], W, H).codigo).toBe("esquerda");
    expect(avaliarRosto([rosto(0.42, -0.2)], W, H).codigo).toBe("direita");
    expect(avaliarRosto([rosto(0.42, 0, 0.25)], W, H).codigo).toBe("suba");
    expect(avaliarRosto([rosto(0.42, 0, -0.25)], W, H).codigo).toBe("desca");
  });
  it("rosto virado: olhe de frente", () => {
    const virado = { olhoEsquerdo: { x: 0.44, y: 0.45 }, olhoDireito: { x: 0.56, y: 0.45 }, nariz: { x: 0.58, y: 0.52 } };
    expect(avaliarRosto([rosto(0.42, 0, 0, virado)], W, H).codigo).toBe("olhe_de_frente");
  });
  it("cabeça inclinada: endireite", () => {
    const inclinado = { olhoEsquerdo: { x: 0.44, y: 0.4 }, olhoDireito: { x: 0.56, y: 0.5 }, nariz: { x: 0.5, y: 0.52 } };
    expect(avaliarRosto([rosto(0.42, 0, 0, inclinado)], W, H).codigo).toBe("endireite");
  });
  it("sem pontos do rosto: decide só por tamanho e posição", () => {
    expect(avaliarRosto([rosto(0.42, 0, 0, null)], W, H).ok).toBe(true);
  });
  it("toda orientação tem texto em português", () => {
    for (const t of Object.values(TEXTO_GUIA)) expect(t.length).toBeGreaterThan(5);
  });
});

describe("movimento", () => {
  it("parado = 0 e mexendo cresce", () => {
    const a = rosto().caixa;
    expect(movimento(a, a, W)).toBe(0);
    expect(movimento(a, rosto(0.42, 0.1).caixa, W)).toBeCloseTo(0.1, 2);
  });
});
