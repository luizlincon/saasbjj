/**
 * Avaliação rápida de um quadro da câmera ANTES de mandá-lo ao serviço de reconhecimento, para o cadastro automático
 * não gastar ida e volta com imagem escura, estourada ou tremida. Não detecta rosto: só filtra o que não tem chance.
 */

export type MotivoQuadro = "escuro" | "claro" | "tremido";

export interface AvaliacaoQuadro {
  ok: boolean;
  motivo: MotivoQuadro | null;
  luminancia: number;
  nitidez: number;
}

const LUM_MIN = 45;
const LUM_MAX = 225;
/** Diferença média entre pixels vizinhos (0-255). Imagem tremida ou fora de foco fica abaixo disto. */
const NITIDEZ_MIN = 2.2;

/** `rgba` = pixels de um canvas (getImageData); amostra uma grade para ser barato mesmo em 1280×720. */
export function avaliarQuadro(rgba: Uint8ClampedArray, largura: number, altura: number): AvaliacaoQuadro {
  if (largura < 2 || altura < 2 || rgba.length < largura * altura * 4) {
    return { ok: false, motivo: "escuro", luminancia: 0, nitidez: 0 };
  }
  const passo = Math.max(1, Math.floor(Math.min(largura, altura) / 80));
  const lum = (x: number, y: number) => {
    const i = (y * largura + x) * 4;
    return 0.299 * rgba[i]! + 0.587 * rgba[i + 1]! + 0.114 * rgba[i + 2]!;
  };
  let soma = 0;
  let n = 0;
  let dif = 0;
  let nd = 0;
  // Só a região central (onde o rosto deve estar).
  const x0 = Math.floor(largura * 0.2);
  const x1 = Math.floor(largura * 0.8) - passo;
  const y0 = Math.floor(altura * 0.1);
  const y1 = Math.floor(altura * 0.9) - passo;
  for (let y = y0; y < y1; y += passo) {
    for (let x = x0; x < x1; x += passo) {
      const a = lum(x, y);
      soma += a;
      n++;
      dif += Math.abs(a - lum(x + passo, y)) + Math.abs(a - lum(x, y + passo));
      nd += 2;
    }
  }
  const luminancia = n ? soma / n : 0;
  const nitidez = nd ? dif / nd : 0;
  const motivo: MotivoQuadro | null = luminancia < LUM_MIN ? "escuro" : luminancia > LUM_MAX ? "claro" : nitidez < NITIDEZ_MIN ? "tremido" : null;
  return { ok: motivo === null, motivo, luminancia, nitidez };
}

/** Texto curto para o usuário, por motivo de recusa (do quadro ou do serviço de reconhecimento). */
export const DICA_CADASTRO: Record<string, string> = {
  escuro: "Está escuro: vá para um lugar com mais luz.",
  claro: "Muita luz atrás ou no rosto: evite contra-luz.",
  tremido: "Segure firme o aparelho.",
  nenhum_rosto: "Posicione o rosto dentro do oval.",
  rosto_pequeno: "Aproxime o rosto da câmera.",
  varios_rostos: "Só o aluno deve aparecer na imagem.",
  deteccao_fraca: "Mostre o rosto inteiro, de frente e bem iluminado.",
  imagem_borrada: "Imagem borrada: segure firme e espere focar.",
  rosto_de_lado: "Olhe de frente para a câmera.",
  imagem_escura: "Está escuro: vá para um lugar com mais luz.",
  imagem_estourada: "Muita luz no rosto: evite luz direta.",
};
