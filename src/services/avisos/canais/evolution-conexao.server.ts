/**
 * Conexão do WhatsApp (Evolution API): estado, QR Code para parear o celular e desconectar.
 * Só o servidor fala com a Evolution; a chave nunca vai para o navegador.
 */

import { ACADEMIA_PADRAO_ID } from "@/lib/academia";

export interface ConfigConexao {
  url: string;
  apiKey: string;
  instance: string;
}

export type EstadoConexao = "conectado" | "conectando" | "desconectado" | "indisponivel";

export type Env = Record<string, string | undefined>;

/** Nome da instância da Evolution de uma academia (a nº 1 usa a do .env; as outras ganham uma só delas). */
export function instanciaDaAcademia(academiaId: string): string {
  return `fa-${academiaId.replace(/-/g, "").slice(0, 16)}`;
}

/**
 * Lê a configuração aceitando os dois nomes das variáveis; `null` se faltar algo. O servidor da Evolution e a chave são da
 * plataforma; a INSTÂNCIA (o número pareado) é de cada academia: só a academia nº 1 usa a instância do .env.
 */
export function configDoEnv(env: Env, academiaId?: string | null): ConfigConexao | null {
  const url = env["EVOLUTION_URL"] || env["EVOLUTION_API_URL"];
  const apiKey = env["EVOLUTION_API_KEY"];
  const instance =
    academiaId && academiaId !== ACADEMIA_PADRAO_ID
      ? instanciaDaAcademia(academiaId)
      : env["EVOLUTION_INSTANCE"] || env["EVOLUTION_API_INSTANCE"];
  // (Sem academia no contexto cai na instância do .env: legado de uma conta só. O SaaS sempre entra com contexto.)
  if (!url || !apiKey || !instance) return null;
  return { url: url.replace(/\/+$/, ""), apiKey, instance };
}

async function chamar(
  cfg: ConfigConexao,
  metodo: "GET" | "POST" | "DELETE",
  caminho: string,
  corpo: unknown,
  fetchFn: typeof fetch,
): Promise<{ status: number; corpo: unknown } | { erro: string }> {
  try {
    const r = await fetchFn(`${cfg.url}${caminho}`, {
      method: metodo,
      headers: { apikey: cfg.apiKey, ...(corpo ? { "content-type": "application/json" } : {}) },
      ...(corpo ? { body: JSON.stringify(corpo) } : {}),
      signal: AbortSignal.timeout(15_000),
    });
    const texto = await r.text();
    let json: unknown = null;
    try {
      json = JSON.parse(texto);
    } catch {
      /* corpo que não é JSON */
    }
    return { status: r.status, corpo: json };
  } catch (e) {
    return { erro: e instanceof Error ? e.message : String(e) };
  }
}

export function estadoDoCorpo(corpo: unknown): EstadoConexao {
  const s = (corpo as { instance?: { state?: unknown }; state?: unknown } | null)?.instance?.state ??
    (corpo as { state?: unknown } | null)?.state;
  if (s === "open") return "conectado";
  if (s === "connecting") return "conectando";
  if (s === "close") return "desconectado";
  return "indisponivel";
}

/** Estado atual da instância. Instância que ainda não existe conta como desconectada. */
export async function consultarEstado(cfg: ConfigConexao, fetchFn: typeof fetch = fetch): Promise<EstadoConexao> {
  const r = await chamar(cfg, "GET", `/instance/connectionState/${encodeURIComponent(cfg.instance)}`, null, fetchFn);
  if ("erro" in r) return "indisponivel";
  if (r.status === 404) return "desconectado";
  if (r.status >= 200 && r.status < 300) return estadoDoCorpo(r.corpo);
  return "indisponivel";
}

export type ResultadoQr =
  | { ok: true; qr: string | null; codigoPareamento: string | null; estado: EstadoConexao }
  | { ok: false; erro: string };

/** Pede o QR Code (cria a instância se ela ainda não existir). */
export async function obterQr(cfg: ConfigConexao, fetchFn: typeof fetch = fetch): Promise<ResultadoQr> {
  const nome = encodeURIComponent(cfg.instance);
  let r = await chamar(cfg, "GET", `/instance/connect/${nome}`, null, fetchFn);
  if (!("erro" in r) && r.status === 404) {
    const c = await chamar(
      cfg,
      "POST",
      "/instance/create",
      { instanceName: cfg.instance, qrcode: true, integration: "WHATSAPP-BAILEYS" },
      fetchFn,
    );
    if ("erro" in c) return { ok: false, erro: c.erro };
    if (c.status < 200 || c.status >= 300) return { ok: false, erro: `não consegui criar a instância (HTTP ${c.status})` };
    r = await chamar(cfg, "GET", `/instance/connect/${nome}`, null, fetchFn);
  }
  if ("erro" in r) return { ok: false, erro: r.erro };
  if (r.status < 200 || r.status >= 300) return { ok: false, erro: `Evolution respondeu HTTP ${r.status}` };

  const c = r.corpo as { base64?: unknown; pairingCode?: unknown; instance?: { state?: unknown } } | null;
  const qr = typeof c?.base64 === "string" && c.base64 ? c.base64 : null;
  const codigo = typeof c?.pairingCode === "string" && c.pairingCode ? c.pairingCode : null;
  // Sem QR e sem código: normalmente já está conectado.
  return { ok: true, qr, codigoPareamento: codigo, estado: qr || codigo ? "conectando" : estadoDoCorpo(c) };
}

/** Desconecta o celular (a instância continua; é só parear de novo). */
export async function desconectar(cfg: ConfigConexao, fetchFn: typeof fetch = fetch): Promise<{ ok: boolean; erro?: string }> {
  const r = await chamar(cfg, "DELETE", `/instance/logout/${encodeURIComponent(cfg.instance)}`, null, fetchFn);
  if ("erro" in r) return { ok: false, erro: r.erro };
  if (r.status >= 200 && r.status < 300) return { ok: true };
  return { ok: false, erro: `Evolution respondeu HTTP ${r.status}` };
}
