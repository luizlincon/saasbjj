import { numeroDoAviso } from "@/lib/loja-aviso";
import { ACADEMIA_PADRAO_ID } from "@/lib/academia";
import { academiaDoContexto } from "@/lib/tenant.server";
import { canalWhatsApp } from "./avisos/canais/escolher-canais.server";

/** Entrega o texto ao dono da loja. `chave` identifica o pedido (a Evolution usa como Idempotency-Key e não manda duas vezes). */
export type AvisarDono = (texto: string, chave: string) => Promise<void>;

const ESPERA_ENTRE_TENTATIVAS_MS = 1500;
const TENTATIVAS = 3;

/**
 * Canal de aviso ao dono pelo WhatsApp (o mesmo da cobrança). `null` quando o aviso está desligado
 * (`LOJA_AVISO_WHATSAPP=desligado`) ou o WhatsApp do portal não está configurado.
 */
export function avisoDoDonoDoAmbiente(
  env: Record<string, string | undefined> = process.env,
  fetchFn?: typeof fetch,
  esperar: (ms: number) => Promise<void> = (ms) => new Promise((r) => setTimeout(r, ms)),
): AvisarDono | null {
  // O número padrão é do dono da academia nº 1: o pedido de outra academia nunca vai para ele.
  const academiaId = academiaDoContexto();
  if (academiaId && academiaId !== ACADEMIA_PADRAO_ID) return null;
  const destino = numeroDoAviso(env);
  if (!destino) return null;
  const canal = canalWhatsApp(env, fetchFn);
  if (!canal) return null;
  return async (texto, chave) => {
    let ultimoErro = "falha no envio";
    for (let tentativa = 1; tentativa <= TENTATIVAS; tentativa++) {
      const r = await canal.enviar({ canal: "whatsapp", destino, texto, templateKey: "loja_pedido_pago", variaveis: {}, idempotencia: chave });
      if (r.ok) return;
      ultimoErro = r.erro ?? ultimoErro;
      if (r.permanente) break; // número inválido, credencial errada: repetir não adianta
      if (tentativa < TENTATIVAS) await esperar(ESPERA_ENTRE_TENTATIVAS_MS);
    }
    throw new Error(ultimoErro);
  };
}
