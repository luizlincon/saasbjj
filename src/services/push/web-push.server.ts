import * as webpush from "web-push";
import type { EnviarPush } from "./push.server";

/**
 * Envio real pelo protocolo Web Push (FCM no Android, Apple no iPhone). Chaves VAPID só no `.env` do servidor:
 * `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` (ex.: `mailto:contato@...` ou o endereço do site).
 * Sem as três, devolve `null` e as notificações ficam desligadas.
 */
export function criarEnvioPush(env: Record<string, string | undefined>): EnviarPush | null {
  const publica = env["VAPID_PUBLIC_KEY"];
  const privada = env["VAPID_PRIVATE_KEY"];
  const assunto = env["VAPID_SUBJECT"];
  if (!publica || !privada || !assunto) return null;
  const vapidDetails = { subject: assunto, publicKey: publica, privateKey: privada };
  return async (inscricao, mensagem) => {
    await webpush.sendNotification(
      { endpoint: inscricao.endpoint, keys: { p256dh: inscricao.p256dh, auth: inscricao.auth } },
      JSON.stringify(mensagem),
      { vapidDetails, TTL: 60 * 60, urgency: "high", timeout: 10_000 },
    );
  };
}
