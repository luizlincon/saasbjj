/** Convite para instalar o sistema na tela inicial do celular. Regras puras; o componente só lê o aparelho. */

export const CHAVE_CONVITE_INSTALAR = "convite-instalar-dispensado";
/** Depois de dispensar, só convida de novo passado este tempo. */
export const REPETIR_CONVITE_MS = 30 * 24 * 60 * 60_000;

export type SistemaDoAparelho = "ios" | "android" | "outro";

export function sistemaDoAparelho(userAgent: string, pontosDeToque = 0): SistemaDoAparelho {
  // Navegadores dentro de outros apps (Instagram, Facebook...) não têm "Adicionar à Tela de Início": não convida.
  if (/FBAN|FBAV|Instagram|Line\/|MicroMessenger|; wv\)/i.test(userAgent)) return "outro";
  // iPadOS 13+ se apresenta como Mac; o toque múltiplo o denuncia.
  if (/iPhone|iPad|iPod/i.test(userAgent) || (/Macintosh/i.test(userAgent) && pontosDeToque > 1)) return "ios";
  if (/Android/i.test(userAgent)) return "android";
  return "outro";
}

/**
 * Convida quando: é celular (iOS ou Android), o app ainda não está instalado (aberto "standalone") e a pessoa não dispensou o
 * convite há menos de 30 dias. No Android, só quando o navegador ofereceu a instalação (`podeInstalar`); no iPhone ela é manual.
 */
export function deveConvidarInstalar(e: {
  sistema: SistemaDoAparelho;
  standalone: boolean;
  podeInstalar: boolean;
  dispensadoEm: number | null;
  agora: number;
}): boolean {
  if (e.standalone || e.sistema === "outro") return false;
  if (e.sistema === "android" && !e.podeInstalar) return false;
  if (e.dispensadoEm !== null && e.agora - e.dispensadoEm >= 0 && e.agora - e.dispensadoEm < REPETIR_CONVITE_MS) return false;
  return true;
}
