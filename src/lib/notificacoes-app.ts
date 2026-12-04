/**
 * Em que pé estão as notificações neste aparelho (tela "Ativar notificações"). Puro, para testar cada caso.
 *
 * iPhone: o Safari só entrega notificação de site INSTALADO na tela de início (iOS 16.4+); aberto no navegador, a API nem existe.
 */
export type EstadoNotificacoes =
  | "carregando"
  | "desligado_no_servidor"
  | "instalar_no_iphone"
  | "sem_suporte"
  | "bloqueado"
  | "pode_ativar"
  | "ativo";

export function estadoDasNotificacoes(e: {
  pronto: boolean;
  chaveDoServidor: string | null | undefined;
  sistema: "ios" | "android" | "outro";
  instalado: boolean;
  temSuporte: boolean;
  permissao: "granted" | "denied" | "default" | null;
  inscrito: boolean;
}): EstadoNotificacoes {
  if (!e.pronto || e.chaveDoServidor === undefined) return "carregando";
  if (!e.chaveDoServidor) return "desligado_no_servidor";
  if (e.sistema === "ios" && !e.instalado) return "instalar_no_iphone";
  if (!e.temSuporte) return "sem_suporte";
  if (e.permissao === "denied") return "bloqueado";
  if (e.permissao === "granted" && e.inscrito) return "ativo";
  return "pode_ativar";
}

/** Chave VAPID (base64url) no formato que o `pushManager.subscribe` aceita. */
export function chaveParaBytes(base64url: string): Uint8Array<ArrayBuffer> {
  const preenchido = base64url + "=".repeat((4 - (base64url.length % 4)) % 4);
  const bin = atob(preenchido.replace(/-/g, "+").replace(/_/g, "/"));
  const bytes = new Uint8Array(new ArrayBuffer(bin.length));
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return bytes;
}
