/**
 * Remove o fundo claro de uma foto de produto e devolve um PNG transparente (blob URL).
 * O fundo é o que se alcança a partir das bordas passando só por pixels quase brancos; branco "de dentro"
 * da peça (estampa) fica intacto, porque está cercado. Roda só no navegador e guarda o resultado por URL.
 */
const LIMITE_FUNDO = 232; // todos os canais >= isto = fundo
const LIMITE_BORDA = 190; // na borda do fundo, quanto mais claro, mais transparente
const LADO_MAXIMO = 1000;

const cache = new Map<string, Promise<string>>();

export function fotoSemFundo(url: string): Promise<string> {
  let p = cache.get(url);
  if (!p) {
    p = processar(url).catch(() => url);
    cache.set(url, p);
  }
  return p;
}

async function processar(url: string): Promise<string> {
  if (typeof document === "undefined") return url;
  const img = new Image();
  img.decoding = "async";
  img.src = url;
  await img.decode();
  const escala = Math.min(1, LADO_MAXIMO / Math.max(img.naturalWidth, img.naturalHeight));
  const w = Math.max(1, Math.round(img.naturalWidth * escala));
  const h = Math.max(1, Math.round(img.naturalHeight * escala));
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) return url;
  ctx.drawImage(img, 0, 0, w, h);
  const dados = ctx.getImageData(0, 0, w, h);
  removerFundo(dados.data, w, h);
  ctx.putImageData(dados, 0, 0);
  const blob = await new Promise<Blob | null>((ok) => canvas.toBlob(ok, "image/png"));
  return blob ? URL.createObjectURL(blob) : url;
}

/** Exportada para teste: altera `px` (RGBA) deixando o fundo transparente. */
export function removerFundo(px: Uint8ClampedArray, w: number, h: number): void {
  const claro = (i: number) => px[i]! >= LIMITE_FUNDO && px[i + 1]! >= LIMITE_FUNDO && px[i + 2]! >= LIMITE_FUNDO;
  const fundo = new Uint8Array(w * h);
  const fila = new Int32Array(w * h);
  let ini = 0;
  let fim = 0;
  const semear = (x: number, y: number) => {
    const k = y * w + x;
    if (!fundo[k] && claro(k * 4)) {
      fundo[k] = 1;
      fila[fim++] = k;
    }
  };
  for (let x = 0; x < w; x++) {
    semear(x, 0);
    semear(x, h - 1);
  }
  for (let y = 0; y < h; y++) {
    semear(0, y);
    semear(w - 1, y);
  }
  while (ini < fim) {
    const k = fila[ini++]!;
    const x = k % w;
    const y = (k - x) / w;
    if (x > 0) semear(x - 1, y);
    if (x < w - 1) semear(x + 1, y);
    if (y > 0) semear(x, y - 1);
    if (y < h - 1) semear(x, y + 1);
  }
  for (let k = 0; k < w * h; k++) {
    const i = k * 4;
    if (fundo[k]) {
      px[i + 3] = 0;
      continue;
    }
    const x = k % w;
    const y = (k - x) / w;
    const vizinhoFundo =
      (x > 0 && fundo[k - 1]) || (x < w - 1 && fundo[k + 1]) || (y > 0 && fundo[k - w]) || (y < h - 1 && fundo[k + w]);
    if (vizinhoFundo) {
      const menor = Math.min(px[i]!, px[i + 1]!, px[i + 2]!);
      if (menor > LIMITE_BORDA) px[i + 3] = Math.round((255 * (LIMITE_FUNDO - menor)) / (LIMITE_FUNDO - LIMITE_BORDA));
    }
  }
}
