/**
 * Recorte da foto de perfil. Contas puras (sem canvas): a tela mostra uma janela quadrada de `caixa` px com a foto por
 * trás, que o usuário aproxima (zoom) e arrasta; o mesmo cálculo gera o JPEG final.
 */

export const TAMANHO_FOTO = 320;
export const ZOOM_MAXIMO = 4;
/** Teto do tamanho do JPEG guardado (em caracteres do data URL). */
export const LIMITE_DATA_URL = 150_000;

export interface Enquadramento {
  /** Escala aplicada à imagem original (px da tela por px da imagem). */
  escala: number;
  /** Canto superior esquerdo da imagem na janela, já limitado para a foto sempre cobrir a janela. */
  x: number;
  y: number;
}

/**
 * `zoom` 1 = foto inteira cobrindo a janela; `dx`/`dy` = deslocamento do centro da foto em relação ao centro da janela.
 * O deslocamento é limitado: nunca sobra borda vazia.
 */
export function enquadrar(img: { w: number; h: number }, caixa: number, zoom: number, dx: number, dy: number): Enquadramento {
  const z = Math.min(ZOOM_MAXIMO, Math.max(1, zoom));
  const escala = (caixa / Math.min(img.w, img.h)) * z;
  const folgaX = Math.max(0, (img.w * escala - caixa) / 2);
  const folgaY = Math.max(0, (img.h * escala - caixa) / 2);
  const cx = Math.min(folgaX, Math.max(-folgaX, dx));
  const cy = Math.min(folgaY, Math.max(-folgaY, dy));
  return {
    escala,
    x: caixa / 2 - (img.w * escala) / 2 + cx,
    y: caixa / 2 - (img.h * escala) / 2 + cy,
  };
}

/** Deslocamento depois de arrastar, já limitado (para guardar no estado e não "acumular" além da borda). */
export function limitarDeslocamento(
  img: { w: number; h: number },
  caixa: number,
  zoom: number,
  dx: number,
  dy: number,
): { dx: number; dy: number } {
  const e = enquadrar(img, caixa, zoom, dx, dy);
  return { dx: e.x - (caixa / 2 - (img.w * e.escala) / 2), dy: e.y - (caixa / 2 - (img.h * e.escala) / 2) };
}

/** Valida o que o servidor aceita: JPEG em base64 e de tamanho razoável. */
export function fotoValida(dataUrl: unknown): dataUrl is string {
  return (
    typeof dataUrl === "string" &&
    dataUrl.length <= LIMITE_DATA_URL &&
    /^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(dataUrl)
  );
}
