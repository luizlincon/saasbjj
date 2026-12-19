// Server-only. Integrações POR ACADEMIA (hoje: Asaas). Segredos cifrados (AES-256-GCM, chave só no servidor).
// A chave do Asaas de cada academia vem da tabela `academia_integracoes`; só a academia nº 1 (a do dono do SaaS) pode cair na
// chave global do `.env` (`ASAAS_API_KEY`). Qualquer outra sem chave própria FALHA: nunca cobra na conta de outra academia.
import { createHash, randomBytes } from "node:crypto";
import { supabaseAdmin, supabaseAdminBruto } from "@/integrations/supabase/client.server";
import { ACADEMIA_PADRAO_ID } from "@/lib/academia";
import { academiaDoContexto } from "@/lib/tenant.server";
import { cifrar, decifrar } from "@/services/trafego-pago.server";

export const ASAAS_NAO_CONFIGURADO = "O Asaas desta academia ainda não foi configurado. Peça ao administrador para cadastrar a chave.";

/** Chave de cifragem dos segredos: `SEGREDOS_CRYPTO_KEY` (ou, enquanto não existir, a do tráfego pago). Mín. 32 caracteres. */
export const segredoMestreDoServidor = (): string | undefined => process.env["SEGREDOS_CRYPTO_KEY"] ?? process.env["TRAFEGO_CRYPTO_KEY"];

export const hashDoToken = (token: string): string => createHash("sha256").update(token).digest("hex");

const TTL_MS = 60_000;
const cache = new Map<string, { ate: number; chave: string | null }>();
export function limparCacheDeIntegracoes(): void {
  cache.clear();
  cacheEnv.clear();
}

/** Chave do Asaas da academia do contexto, ou null se ela não tem (e não pode usar a global). */
export async function chaveDoAsaasOuNull(): Promise<string | null> {
  const academiaId = academiaDoContexto();
  // Sem contexto não há dados escopados para ler; só o modo de uma conta (legado/testes) usa a chave global.
  if (!academiaId) return process.env["ASAAS_API_KEY"] ?? null;

  const guardado = cache.get(academiaId);
  if (guardado && guardado.ate > Date.now()) return guardado.chave;

  const { data, error } = await (supabaseAdmin as any)
    .from("academia_integracoes")
    .select("segredos_cifrados")
    .eq("provedor", "asaas")
    .maybeSingle();
  if (error) throw error;

  let chave: string | null = null;
  const cifrado = (data as { segredos_cifrados?: string | null } | null)?.segredos_cifrados;
  if (cifrado) chave = decifrar(cifrado, segredoMestreDoServidor())["apiKey"] ?? null;
  if (!chave && academiaId === ACADEMIA_PADRAO_ID) chave = process.env["ASAAS_API_KEY"] ?? null;

  cache.set(academiaId, { ate: Date.now() + TTL_MS, chave });
  return chave;
}

export async function chaveDoAsaas(): Promise<string> {
  const chave = await chaveDoAsaasOuNull();
  if (!chave) throw new Error(ASAAS_NAO_CONFIGURADO);
  return chave;
}

export async function asaasConfigurado(): Promise<boolean> {
  try {
    return (await chaveDoAsaasOuNull()) !== null;
  } catch {
    return false;
  }
}

/** Academia dona do token do webhook do Asaas (comparando só o hash). null = token desconhecido. */
export async function academiaDoTokenDoWebhook(token: string | null | undefined): Promise<string | null> {
  if (!token) return null;
  const { data } = await (supabaseAdminBruto as any)
    .from("academia_integracoes")
    .select("academia_id")
    .eq("provedor", "asaas")
    .eq("token_webhook_hash", hashDoToken(token))
    .maybeSingle();
  return (data as { academia_id?: string } | null)?.academia_id ?? null;
}

export interface StatusDoAsaas {
  configurado: boolean;
  /** Só os 4 últimos caracteres da chave (nunca a chave inteira). */
  chaveFinal: string | null;
  usaChaveGlobal: boolean;
  chaveDeCifragemConfigurada: boolean;
}

export async function statusDoAsaas(): Promise<StatusDoAsaas> {
  const { data } = await (supabaseAdmin as any).from("academia_integracoes").select("publicos").eq("provedor", "asaas").maybeSingle();
  const proprio = (data as { publicos?: { chaveFinal?: string } } | null)?.publicos?.chaveFinal ?? null;
  const global = academiaDoContexto() === ACADEMIA_PADRAO_ID && !!process.env["ASAAS_API_KEY"];
  return {
    configurado: proprio !== null || global,
    chaveFinal: proprio,
    usaChaveGlobal: proprio === null && global,
    chaveDeCifragemConfigurada: (segredoMestreDoServidor() ?? "").length >= 32,
  };
}

/** Guarda a chave do Asaas da academia (cifrada) e gera um token NOVO para o webhook, devolvido UMA vez. */
export async function salvarAsaas(apiKey: string): Promise<{ tokenDoWebhook: string }> {
  const chave = apiKey.trim();
  if (chave.length < 20 || chave.length > 400 || /\s/.test(chave)) throw new Error("Chave do Asaas inválida.");
  const token = randomBytes(24).toString("hex");
  const { error } = await (supabaseAdmin as any).from("academia_integracoes").upsert(
    {
      provedor: "asaas",
      segredos_cifrados: cifrar({ apiKey: chave }, segredoMestreDoServidor()),
      publicos: { chaveFinal: chave.slice(-4) },
      token_webhook_hash: hashDoToken(token),
      atualizado_em: new Date().toISOString(),
    },
    { onConflict: "academia_id,provedor" },
  );
  if (error) throw error;
  limparCacheDeIntegracoes();
  return { tokenDoWebhook: token };
}

export async function removerAsaas(): Promise<void> {
  const { error } = await (supabaseAdmin as any).from("academia_integracoes").delete().eq("provedor", "asaas");
  if (error) throw error;
  limparCacheDeIntegracoes();
}

// ───────────── WhatsApp (Evolution) por academia ─────────────
type Env = Record<string, string | undefined>;
const cacheEnv = new Map<string, { ate: number; env: Env }>();

/** Env "virtual" da academia do contexto: a academia nº 1 (e o modo sem contexto) usa o do servidor; as outras só o WhatsApp
 *  próprio. Sem configuração própria tudo fica DESLIGADO: nunca sai mensagem pelo número de outra academia nem para o dono do SaaS. */
export async function envDaAcademia(): Promise<Env> {
  const academiaId = academiaDoContexto();
  if (!academiaId || academiaId === ACADEMIA_PADRAO_ID) return process.env;
  const guardado = cacheEnv.get(academiaId);
  if (guardado && guardado.ate > Date.now()) return guardado.env;

  const env: Env = {
    WHATSAPP_PROVIDER: "desligado",
    EMAIL_PROVIDER: "desligado",
    LOJA_AVISO_WHATSAPP: "desligado",
    ...(process.env["PUBLIC_SITE_URL"] ? { PUBLIC_SITE_URL: process.env["PUBLIC_SITE_URL"] } : {}),
  };
  const { data, error } = await (supabaseAdmin as any)
    .from("academia_integracoes")
    .select("segredos_cifrados, publicos")
    .eq("provedor", "whatsapp")
    .maybeSingle();
  if (error) throw error;
  const linha = data as { segredos_cifrados?: string | null; publicos?: { url?: string; instance?: string; numeroDono?: string } } | null;
  if (linha?.segredos_cifrados && linha.publicos?.url && linha.publicos.instance) {
    const apiKey = decifrar(linha.segredos_cifrados, segredoMestreDoServidor())["apiKey"];
    if (apiKey) {
      env["WHATSAPP_PROVIDER"] = "evolution";
      env["EVOLUTION_URL"] = linha.publicos.url;
      env["EVOLUTION_INSTANCE"] = linha.publicos.instance;
      env["EVOLUTION_API_KEY"] = apiKey;
      if (linha.publicos.numeroDono) env["LOJA_AVISO_WHATSAPP"] = linha.publicos.numeroDono;
    }
  }
  cacheEnv.set(academiaId, { ate: Date.now() + TTL_MS, env });
  return env;
}

export interface StatusDoWhatsApp {
  configurado: boolean;
  url: string | null;
  instance: string | null;
  numeroDono: string | null;
  usaServidor: boolean;
}

export async function statusDoWhatsApp(): Promise<StatusDoWhatsApp> {
  const { data } = await (supabaseAdmin as any).from("academia_integracoes").select("publicos").eq("provedor", "whatsapp").maybeSingle();
  const p = (data as { publicos?: { url?: string; instance?: string; numeroDono?: string } } | null)?.publicos;
  const usaServidor = !p && (academiaDoContexto() === ACADEMIA_PADRAO_ID || !academiaDoContexto());
  return { configurado: !!p || usaServidor, url: p?.url ?? null, instance: p?.instance ?? null, numeroDono: p?.numeroDono ?? null, usaServidor };
}

export interface EntradaWhatsApp {
  url: string;
  instance: string;
  apiKey: string;
  numeroDono?: string | undefined;
}

export async function salvarWhatsApp(e: EntradaWhatsApp): Promise<void> {
  let url: URL;
  try {
    url = new URL(e.url.trim());
  } catch {
    throw new Error("Endereço da Evolution inválido.");
  }
  if (url.protocol !== "https:") throw new Error("O endereço da Evolution precisa começar com https://");
  const instance = e.instance.trim();
  const apiKey = e.apiKey.trim();
  if (!/^[\w.-]{1,80}$/.test(instance)) throw new Error("Nome da instância inválido.");
  if (apiKey.length < 8 || apiKey.length > 400 || /\s/.test(apiKey)) throw new Error("Chave da Evolution inválida.");
  const digitos = (e.numeroDono ?? "").replace(/\D/g, "");
  const numeroDono = digitos ? (digitos.length <= 11 ? `55${digitos}` : digitos) : undefined;
  if (numeroDono && !/^55\d{10,11}$/.test(numeroDono)) throw new Error("Número do WhatsApp do dono inválido (DDD + número).");
  const { error } = await (supabaseAdmin as any).from("academia_integracoes").upsert(
    {
      provedor: "whatsapp",
      segredos_cifrados: cifrar({ apiKey }, segredoMestreDoServidor()),
      publicos: { url: url.origin + url.pathname.replace(/\/+$/, ""), instance, ...(numeroDono ? { numeroDono } : {}) },
      atualizado_em: new Date().toISOString(),
    },
    { onConflict: "academia_id,provedor" },
  );
  if (error) throw error;
  cacheEnv.clear();
}

export async function removerWhatsApp(): Promise<void> {
  const { error } = await (supabaseAdmin as any).from("academia_integracoes").delete().eq("provedor", "whatsapp");
  if (error) throw error;
  cacheEnv.clear();
}
