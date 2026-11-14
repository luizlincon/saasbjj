import { describe, expect, it } from "vitest";
import { removerFundo } from "./foto-sem-fundo";

/** 5x3: fundo branco, camiseta preta no meio com um pixel branco de estampa cercado por preto. */
function imagem(): Uint8ClampedArray {
  const w = 5;
  const h = 3;
  const px = new Uint8ClampedArray(w * h * 4);
  for (let k = 0; k < w * h; k++) px.set([255, 255, 255, 255], k * 4);
  const preto = (x: number, y: number) => px.set([10, 10, 10, 255], (y * w + x) * 4);
  for (const x of [1, 2, 3]) for (const y of [0, 1, 2]) preto(x, y);
  px.set([255, 255, 255, 255], (1 * w + 2) * 4); // estampa branca no centro
  return px;
}

describe("removerFundo", () => {
  it("deixa o fundo transparente e preserva a peça e o branco de dentro dela", () => {
    const px = imagem();
    removerFundo(px, 5, 3);
    const alfa = (x: number, y: number) => px[(y * 5 + x) * 4 + 3];
    expect(alfa(0, 0)).toBe(0);
    expect(alfa(4, 2)).toBe(0);
    expect(alfa(1, 1)).toBe(255);
    expect(alfa(2, 1)).toBe(255); // branco da estampa continua opaco
  });
});
