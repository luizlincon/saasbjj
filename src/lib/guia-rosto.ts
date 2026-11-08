/**
 * Orientação em tempo real para o cadastro facial: a partir da posição do rosto no quadro (detector no próprio
 * aparelho), diz o que o aluno precisa fazer (aproximar, afastar, centralizar, olhar de frente) ou libera a captura.
 * Função pura: o detector entrega números, aqui só se decide o que dizer.
 */

export interface CaixaRosto {
  x: number;
  y: number;
  largura: number;
  altura: number;
}

/** Pontos do rosto em coordenadas normalizadas (0 a 1) do quadro. */
export interface PontosRosto {
  olhoEsquerdo: { x: number; y: number };
  olhoDireito: { x: number; y: number };
  nariz: { x: number; y: number };
}

export interface DeteccaoRosto {
  caixa: CaixaRosto;
  pontos?: PontosRosto | undefined;
}

export type CodigoGuia =
  | "nenhum_rosto"
  | "varios_rostos"
  | "aproxime"
  | "afaste"
  | "centralize"
  | "suba"
  | "desca"
  | "esquerda"
  | "direita"
  | "olhe_de_frente"
  | "endireite"
  | "ok";

export interface Guia {
  codigo: CodigoGuia;
  ok: boolean;
  texto: string;
}

export const TEXTO_GUIA: Record<CodigoGuia, string> = {
  nenhum_rosto: "Posicione o rosto dentro do oval.",
  varios_rostos: "Só o aluno deve aparecer na imagem.",
  aproxime: "Aproxime o rosto da câmera.",
  afaste: "Afaste um pouco o rosto da câmera.",
  centralize: "Centralize o rosto no oval.",
  suba: "Suba um pouco o aparelho: o rosto está alto demais.",
  desca: "Desça um pouco o aparelho: o rosto está baixo demais.",
  esquerda: "Mova o rosto um pouco para a esquerda da tela.",
  direita: "Mova o rosto um pouco para a direita da tela.",
  olhe_de_frente: "Olhe direto para a câmera, sem virar o rosto.",
  endireite: "Endireite a cabeça, sem inclinar.",
  ok: "Perfeito, fique parado…",
};

/** Largura do rosto ÷ largura do quadro. Menos que o mínimo é longe (o reconhecimento erra); mais que o máximo corta o rosto. */
export const LARGURA_REL_MIN = 0.3;
export const LARGURA_REL_MAX = 0.62;
const DESVIO_CENTRO_X = 0.1;
const DESVIO_CENTRO_Y = 0.12;
/** Nariz fora do meio dos olhos (fração da distância entre os olhos): rosto virado. */
const GUINADA_MAX = 0.2;
/** Inclinação da linha dos olhos, em graus. */
const INCLINACAO_MAX = 10;

const guia = (codigo: CodigoGuia): Guia => ({ codigo, ok: codigo === "ok", texto: TEXTO_GUIA[codigo] });

export function avaliarRosto(deteccoes: DeteccaoRosto[], largura: number, altura: number): Guia {
  if (deteccoes.length === 0) return guia("nenhum_rosto");
  if (deteccoes.length > 1) return guia("varios_rostos");
  const { caixa, pontos } = deteccoes[0]!;

  const rel = caixa.largura / largura;
  if (rel < LARGURA_REL_MIN) return guia("aproxime");
  if (rel > LARGURA_REL_MAX) return guia("afaste");

  const cx = (caixa.x + caixa.largura / 2) / largura - 0.5;
  const cy = (caixa.y + caixa.altura / 2) / altura - 0.5;
  if (Math.abs(cx) > DESVIO_CENTRO_X) return guia(cx > 0 ? "esquerda" : "direita");
  if (Math.abs(cy) > DESVIO_CENTRO_Y) return guia(cy > 0 ? "suba" : "desca");

  if (pontos) {
    const dx = pontos.olhoDireito.x - pontos.olhoEsquerdo.x;
    const dy = pontos.olhoDireito.y - pontos.olhoEsquerdo.y;
    const distancia = Math.hypot(dx, dy);
    if (distancia > 0) {
      const meioX = (pontos.olhoEsquerdo.x + pontos.olhoDireito.x) / 2;
      if (Math.abs(pontos.nariz.x - meioX) / distancia > GUINADA_MAX) return guia("olhe_de_frente");
      if (Math.abs((Math.atan2(dy, dx) * 180) / Math.PI) > INCLINACAO_MAX) return guia("endireite");
    }
  }
  return guia("ok");
}

/** Quanto o rosto se mexeu entre dois quadros (fração da largura do quadro): parado = captura nítida. */
export function movimento(a: CaixaRosto, b: CaixaRosto, largura: number): number {
  return Math.hypot(a.x + a.largura / 2 - (b.x + b.largura / 2), a.y + a.altura / 2 - (b.y + b.altura / 2)) / largura;
}
