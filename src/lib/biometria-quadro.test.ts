import { describe, expect, it } from "vitest";
import { avaliarQuadro, DICA_CADASTRO } from "./biometria-quadro";

const W = 160;
const H = 120;
function imagem(f: (x: number, y: number) => number) {
  const d = new Uint8ClampedArray(W * H * 4);
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const v = f(x, y);
      const i = (y * W + x) * 4;
      d[i] = d[i + 1] = d[i + 2] = v;
      d[i + 3] = 255;
    }
  return d;
}
// padrão com bordas (xadrez suave) em torno de um brilho médio
const xadrez = (base: number) => (x: number, y: number) => base + (((x >> 2) + (y >> 2)) % 2 ? 22 : -22);

describe("avaliarQuadro", () => {
  it("imagem normal com detalhe é aceita", () => {
    const r = avaliarQuadro(imagem(xadrez(130)), W, H);
    expect(r).toMatchObject({ ok: true, motivo: null });
  });
  it("escura é recusada", () => {
    expect(avaliarQuadro(imagem(xadrez(15)), W, H).motivo).toBe("escuro");
  });
  it("estourada é recusada", () => {
    expect(avaliarQuadro(imagem(xadrez(245)), W, H).motivo).toBe("claro");
  });
  it("lisa (sem detalhe, fora de foco ou tampada) é recusada como tremida", () => {
    expect(avaliarQuadro(imagem(() => 130), W, H).motivo).toBe("tremido");
  });
  it("tamanho inválido não quebra", () => {
    expect(avaliarQuadro(new Uint8ClampedArray(4), 1, 1).ok).toBe(false);
  });
  it("toda recusa tem uma dica em português", () => {
    for (const k of ["escuro", "claro", "tremido", "nenhum_rosto", "rosto_pequeno", "varios_rostos"]) expect(DICA_CADASTRO[k]).toBeTruthy();
  });
});
