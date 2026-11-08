import { avaliarDimensoesImagem, dimensoesAlvo, LADO_MAXIMO_IMAGEM, LIMITE_IMAGEM, TAMANHO_MAXIMO_ARQUIVO, TIPOS_IMAGEM } from "@/lib/anuncios";

/**
 * Prepara a imagem escolhida pela pessoa (galeria do celular, arquivo do computador, arrastada ou colada): confere o tipo e o
 * tamanho, corrige a rotação da foto, reduz mantendo a proporção e grava como JPEG pequeno (data URL). Refazer a imagem no
 * navegador também remove dados escondidos da foto (localização, câmera). Só roda no navegador.
 */

export class ErroImagem extends Error {}

async function abrir(file: File): Promise<{ fonte: CanvasImageSource; w: number; h: number }> {
  if (typeof createImageBitmap === "function") {
    try {
      const bmp = await createImageBitmap(file, { imageOrientation: "from-image" });
      return { fonte: bmp, w: bmp.width, h: bmp.height };
    } catch {
      /* cai para o <img> */
    }
  }
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((ok, falha) => {
      const i = new Image();
      i.onload = () => ok(i);
      i.onerror = () => falha(new ErroImagem("Não consegui abrir essa imagem."));
      i.src = url;
    });
    return { fonte: img, w: img.naturalWidth, h: img.naturalHeight };
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** Imagem pronta + avisos sobre o tamanho original (pequena, não quadrada). */
export interface ImagemPreparada {
  dataUrl: string;
  avisos: string[];
}

export async function prepararImagem(file: File): Promise<ImagemPreparada> {
  if (!TIPOS_IMAGEM.includes(file.type)) throw new ErroImagem("Use uma imagem JPG, PNG, WebP ou GIF.");
  if (file.size > TAMANHO_MAXIMO_ARQUIVO) throw new ErroImagem("A imagem é grande demais (máximo 15 MB).");

  const { fonte, w, h } = await abrir(file);
  if (!w || !h) throw new ErroImagem("Não consegui abrir essa imagem.");
  const medida = avaliarDimensoesImagem(w, h);
  if (medida.erro) throw new ErroImagem(medida.erro);

  let lado = LADO_MAXIMO_IMAGEM;
  for (let tentativa = 0; tentativa < 4; tentativa++) {
    const alvo = dimensoesAlvo(w, h, lado);
    const canvas = document.createElement("canvas");
    canvas.width = alvo.w;
    canvas.height = alvo.h;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new ErroImagem("Seu navegador não conseguiu processar a imagem.");
    ctx.fillStyle = "#ffffff"; // PNG/WebP transparente vira fundo branco no JPEG
    ctx.fillRect(0, 0, alvo.w, alvo.h);
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(fonte, 0, 0, alvo.w, alvo.h);
    for (let q = 0.88; q >= 0.5; q -= 0.08) {
      const url = canvas.toDataURL("image/jpeg", q);
      if (url.length <= LIMITE_IMAGEM) return { dataUrl: url, avisos: medida.avisos };
    }
    lado = Math.round(lado * 0.75); // ainda grande: reduz a imagem e tenta de novo
  }
  throw new ErroImagem("Não consegui deixar essa imagem pequena o bastante. Tente outra.");
}

/** Primeira imagem de um evento de colar (Ctrl+V), se houver. */
export function imagemDaAreaDeTransferencia(e: ClipboardEvent): File | null {
  for (const item of Array.from(e.clipboardData?.items ?? [])) {
    if (item.kind === "file" && item.type.startsWith("image/")) return item.getAsFile();
  }
  return null;
}
