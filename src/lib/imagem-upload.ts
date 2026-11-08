import {
  avaliarBanner,
  avaliarBannerCelular,
  avaliarDimensoesImagem,
  BANNER,
  avaliarGif,
  avaliarVideo,
  dimensoesAlvo,
  LADO_MAXIMO_IMAGEM,
  LIMITE_IMAGEM,
  LIMITES_MIDIA,
  TAMANHO_MAXIMO_ARQUIVO,
  TIPOS_IMAGEM,
  TIPOS_VIDEO,
  type TipoMidia,
} from "@/lib/anuncios";

/**
 * Prepara o que a pessoa escolheu (galeria do celular, arquivo do computador, arrastado ou colado):
 *  - imagem comum: confere o tipo e o tamanho, corrige a rotação, reduz mantendo a proporção e grava como JPEG pequeno
 *    (refazer a imagem também remove dados escondidos da foto, como localização e câmera);
 *  - GIF animado: guarda o arquivo como veio (se couber no limite) e gera um quadro de capa em JPEG;
 *  - vídeo curto (MP4/WebM, estilo "trailer"): confere peso, duração e se o navegador consegue tocar, guarda o arquivo e gera a capa.
 * Só roda no navegador.
 */

export class ErroImagem extends Error {}

/** Onde a imagem vai ser usada: anúncio comum (quadrada), banner completo (larga, com o texto dentro) ou a versão de celular do banner. */
export type UsoImagem = "padrao" | "banner" | "celular";
interface OpcoesJpeg {
  ladoMax: number;
  limite: number;
}
const OPCOES_JPEG: Record<UsoImagem, OpcoesJpeg> = {
  padrao: { ladoMax: LADO_MAXIMO_IMAGEM, limite: LIMITE_IMAGEM },
  banner: { ladoMax: BANNER.ladoMaximo, limite: BANNER.limiteDataUrl },
  celular: { ladoMax: 1000, limite: 250_000 },
};

async function abrir(file: Blob): Promise<{ fonte: CanvasImageSource; w: number; h: number }> {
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

/** Desenha a fonte em JPEG, reduzindo (qualidade e depois tamanho) até caber no limite da imagem. */
function jpegDe(fonte: CanvasImageSource, w: number, h: number, opc: OpcoesJpeg = OPCOES_JPEG.padrao): string {
  let lado = opc.ladoMax;
  for (let tentativa = 0; tentativa < 4; tentativa++) {
    const alvo = dimensoesAlvo(w, h, lado);
    const canvas = document.createElement("canvas");
    canvas.width = alvo.w;
    canvas.height = alvo.h;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new ErroImagem("Seu navegador não conseguiu processar a imagem.");
    ctx.fillStyle = "#ffffff"; // PNG/WebP/GIF transparente vira fundo branco no JPEG
    ctx.fillRect(0, 0, alvo.w, alvo.h);
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(fonte, 0, 0, alvo.w, alvo.h);
    for (let q = 0.88; q >= 0.5; q -= 0.08) {
      const url = canvas.toDataURL("image/jpeg", q);
      if (url.length <= opc.limite) return url;
    }
    lado = Math.round(lado * 0.75); // ainda grande: reduz a imagem e tenta de novo
  }
  throw new ErroImagem("Não consegui deixar essa imagem pequena o bastante. Tente outra.");
}

/**
 * Duração real do vídeo. Gravações de tela e de navegador (WebM) muitas vezes não trazem a duração no arquivo e o navegador
 * responde "infinito": nesse caso vai ao fim do vídeo para descobrir o tempo de verdade e volta ao começo.
 */
async function duracaoReal(v: HTMLVideoElement): Promise<number> {
  if (Number.isFinite(v.duration) && v.duration > 0) return v.duration;
  await new Promise<void>((ok) => {
    const tempo = window.setTimeout(ok, 5000);
    v.ontimeupdate = () => {
      if (Number.isFinite(v.duration)) {
        window.clearTimeout(tempo);
        ok();
      }
    };
    v.currentTime = 1e7;
  });
  const d = v.duration;
  v.ontimeupdate = null;
  v.currentTime = 0;
  return d;
}

function lerComoDataUrl(file: Blob): Promise<string> {
  return new Promise((ok, falha) => {
    const r = new FileReader();
    r.onload = () => ok(String(r.result));
    r.onerror = () => falha(new ErroImagem("Não consegui ler o arquivo."));
    r.readAsDataURL(file);
  });
}

async function primeirosBytes(file: Blob, n = 16): Promise<Uint8Array> {
  return new Uint8Array(await file.slice(0, n).arrayBuffer());
}

const texto = (b: Uint8Array, de: number, ate: number) => String.fromCharCode(...b.slice(de, ate));

/** Resultado do envio: sempre uma imagem estática (a própria imagem, ou a capa) e, se for animado, a mídia. */
export interface MidiaPreparada {
  imagem: string;
  midia: { tipo: TipoMidia; dataUrl: string } | null;
  avisos: string[];
}

async function prepararImagemComum(file: File, uso: UsoImagem): Promise<MidiaPreparada> {
  if (file.size > TAMANHO_MAXIMO_ARQUIVO) throw new ErroImagem("A imagem é grande demais (máximo 15 MB).");
  const { fonte, w, h } = await abrir(file);
  if (!w || !h) throw new ErroImagem("Não consegui abrir essa imagem.");
  const medida = uso === "banner" ? avaliarBanner(w, h) : uso === "celular" ? avaliarBannerCelular(w, h) : avaliarDimensoesImagem(w, h);
  if (medida.erro) throw new ErroImagem(medida.erro);
  return { imagem: jpegDe(fonte, w, h, OPCOES_JPEG[uso]), midia: null, avisos: medida.avisos };
}

async function prepararGif(file: File, uso: UsoImagem): Promise<MidiaPreparada> {
  const cab = await primeirosBytes(file, 6);
  if (!texto(cab, 0, 4).startsWith("GIF8")) throw new ErroImagem("Esse arquivo não é um GIF de verdade.");
  const { fonte, w, h } = await abrir(file); // primeiro quadro
  const medida = avaliarGif({ bytes: file.size, w, h });
  if (medida.erro) throw new ErroImagem(medida.erro);
  return { imagem: jpegDe(fonte, w, h, OPCOES_JPEG[uso]), midia: { tipo: "gif", dataUrl: await lerComoDataUrl(file) }, avisos: medida.avisos };
}

async function prepararVideo(file: File, uso: UsoImagem): Promise<MidiaPreparada> {
  const cab = await primeirosBytes(file, 12);
  const ehMp4 = texto(cab, 4, 8) === "ftyp";
  const ehWebm = cab[0] === 0x1a && cab[1] === 0x45 && cab[2] === 0xdf && cab[3] === 0xa3;
  if (!ehMp4 && !ehWebm) throw new ErroImagem("Esse arquivo não parece um vídeo MP4 ou WebM. Exporte o vídeo como MP4 (H.264).");

  if (file.size > LIMITES_MIDIA.videoBytes) {
    const erro = avaliarVideo({ bytes: file.size, duracao: 5, w: 1280, h: 720 }).erro;
    if (erro) throw new ErroImagem(erro);
  }

  const url = URL.createObjectURL(file);
  try {
    const v = document.createElement("video");
    v.muted = true;
    v.playsInline = true;
    v.preload = "auto";
    v.src = url;
    await new Promise<void>((ok, falha) => {
      const tempo = window.setTimeout(() => falha(new ErroImagem("O vídeo demorou demais para abrir. Tente um arquivo menor.")), 15_000);
      v.onloadeddata = () => {
        window.clearTimeout(tempo);
        ok();
      };
      v.onerror = () => {
        window.clearTimeout(tempo);
        falha(new ErroImagem("Este navegador não consegue tocar esse vídeo. Exporte como MP4 (H.264) e envie de novo."));
      };
    });

    const duracao = await duracaoReal(v);
    const medida = avaliarVideo({ bytes: file.size, duracao, w: v.videoWidth, h: v.videoHeight });
    if (medida.erro) throw new ErroImagem(medida.erro);

    // Quadro de capa: um pouco depois do começo (o primeiro quadro costuma ser preto).
    v.currentTime = Math.min(1, duracao / 3);
    await new Promise<void>((ok) => {
      const tempo = window.setTimeout(ok, 4000);
      v.onseeked = () => {
        window.clearTimeout(tempo);
        ok();
      };
    });
    const capa = jpegDe(v, v.videoWidth, v.videoHeight, OPCOES_JPEG[uso]);

    const dataUrl = await lerComoDataUrl(file);
    const mime = ehWebm ? "video/webm" : "video/mp4"; // .mov (H.264) vai como MP4
    const final = dataUrl.replace(/^data:[^;]*;base64,/, `data:${mime};base64,`);
    if (final.length > LIMITES_MIDIA.dataUrlMax) throw new ErroImagem("O vídeo é grande demais depois de preparado. Use um menor (até 5 MB).");
    const avisos = [...medida.avisos];
    if (ehWebm) avisos.push("WebM não toca em alguns iPhones antigos. Se puder, envie em MP4 (H.264).");
    return { imagem: capa, midia: { tipo: "video", dataUrl: final }, avisos };
  } finally {
    URL.revokeObjectURL(url);
  }
}

export async function prepararMidia(file: File, uso: UsoImagem = "padrao"): Promise<MidiaPreparada> {
  const animado = file.type === "image/gif" || TIPOS_VIDEO.includes(file.type) || /\.(mp4|webm|mov)$/i.test(file.name);
  if (uso === "celular" && animado) throw new ErroImagem("A versão de celular é uma imagem comum (JPG, PNG ou WebP), sem GIF nem vídeo.");
  if (file.type === "image/gif") return prepararGif(file, uso);
  if (animado) return prepararVideo(file, uso);
  if (TIPOS_IMAGEM.includes(file.type)) return prepararImagemComum(file, uso);
  throw new ErroImagem("Formato não aceito. Use imagem (JPG, PNG, WebP), GIF ou vídeo (MP4, WebM).");
}

/** Primeiro arquivo de imagem ou vídeo de um evento de colar (Ctrl+V), se houver. */
export function imagemDaAreaDeTransferencia(e: ClipboardEvent): File | null {
  for (const item of Array.from(e.clipboardData?.items ?? [])) {
    if (item.kind === "file" && (item.type.startsWith("image/") || item.type.startsWith("video/"))) return item.getAsFile();
  }
  return null;
}
