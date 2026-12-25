/** Regras do envio da logo da academia (valem no navegador e no servidor). */
export const BALDE_LOGOS = "logos";
export const LOGO_MAX_BYTES = 1024 * 1024;
/** Tamanhos tentados, em pixels do maior lado, até a imagem caber no limite. */
export const LOGO_LADOS = [600, 400, 280];

const PREFIXO = "data:image/png;base64,";
const ASSINATURA_PNG = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

/** Data URL do navegador -> bytes do PNG, ou null se não for um PNG de verdade dentro do limite. */
export function lerLogoEnviada(dataUrl: string): Uint8Array | null {
  if (!dataUrl.startsWith(PREFIXO)) return null;
  const base64 = dataUrl.slice(PREFIXO.length);
  if (!base64 || base64.length > Math.ceil(LOGO_MAX_BYTES / 3) * 4) return null;
  let binario: string;
  try {
    binario = atob(base64);
  } catch {
    return null;
  }
  if (binario.length > LOGO_MAX_BYTES) return null;
  const bytes = Uint8Array.from(binario, (c) => c.charCodeAt(0));
  return ASSINATURA_PNG.every((b, i) => bytes[i] === b) ? bytes : null;
}
