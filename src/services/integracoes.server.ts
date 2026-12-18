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
