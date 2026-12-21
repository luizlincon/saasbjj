// Server-only. Integrações POR ACADEMIA (hoje: Asaas). Segredos cifrados (AES-256-GCM, chave só no servidor).
// A chave do Asaas de cada academia vem da tabela `academia_integracoes`; só a academia nº 1 (a do dono do SaaS) pode cair na
// chave global do `.env` (`ASAAS_API_KEY`). Qualquer outra sem chave própria FALHA: nunca cobra na conta de outra academia.
import { createHash, randomBytes } from "node:crypto";
import { supabaseAdmin, supabaseAdminBruto } from "@/integrations/supabase/client.server";
import { ACADEMIA_PADRAO_ID } from "@/lib/academia";
import { academiaDoContexto } from "@/lib/tenant.server";
import { cifrar, decifrar } from "@/services/trafego-pago.server";
import { AsaasPlataforma } from "@/lib/payments/asaas-plataforma.server";
import { montarSubconta, montarWebhook, percentualDaComissao, splitDaPlataforma, temErrosDaSubconta, validarSubconta, type EntradaDaSubconta } from "@/lib/subconta-asaas";

export const ASAAS_NAO_CONFIGURADO = "O Asaas desta academia ainda não foi configurado. Peça ao administrador para cadastrar a chave.";

/** Chave de cifragem dos segredos: `SEGREDOS_CRYPTO_KEY` (ou, enquanto não existir, a do tráfego pago). Mín. 32 caracteres. */
export const segredoMestreDoServidor = (): string | undefined => process.env["SEGREDOS_CRYPTO_KEY"] ?? process.env["TRAFEGO_CRYPTO_KEY"];

export const hashDoToken = (token: string): string => createHash("sha256").update(token).digest("hex");

const TTL_MS = 60_000;
const cache = new Map<string, { ate: number; chave: string | null; subconta: boolean }>();
export function limparCacheDeIntegracoes(): void {
  cache.clear();
}

/** Chave do Asaas da academia do contexto, ou null se ela não tem (e não pode usar a global). */
export async function chaveDoAsaasOuNull(): Promise<string | null> {
  const academiaId = academiaDoContexto();
  // Sem contexto não há dados escopados para ler; só o modo de uma conta (legado/testes) usa a chave global.
  // (Hoje nenhum caminho chega aqui sem contexto: o from() escopado lança antes. Se um dia isso mudar, falhe fechado.)
  if (!academiaId) return process.env["ASAAS_API_KEY"] ?? null;

  const guardado = cache.get(academiaId);
  if (guardado && guardado.ate > Date.now()) return guardado.chave;

  const { data, error } = await (supabaseAdmin as any)
    .from("academia_integracoes")
    .select("segredos_cifrados, publicos")
    .eq("provedor", "asaas")
    .maybeSingle();
  if (error) throw error;

  let chave: string | null = null;
  const subconta = (data as { publicos?: { subconta?: boolean } } | null)?.publicos?.subconta === true;
  const cifrado = (data as { segredos_cifrados?: string | null } | null)?.segredos_cifrados;
  if (cifrado) chave = decifrar(cifrado, segredoMestreDoServidor())["apiKey"] ?? null;
  if (!chave && academiaId === ACADEMIA_PADRAO_ID) chave = process.env["ASAAS_API_KEY"] ?? null;

  cache.set(academiaId, { ate: Date.now() + TTL_MS, chave, subconta });
  return chave;
}

/**
 * Comissão da plataforma em cada cobrança (split para a carteira do dono do SaaS). SÓ para academia com subconta criada pelo
 * sistema, e só quando `SAAS_COMISSAO_PERCENTUAL` e `SAAS_ASAAS_WALLET_ID` estão no .env. Sem isso: sem split (nada muda).
 */
export async function splitDaComissao(): Promise<{ walletId: string; percentualValue: number }[] | undefined> {
  const percentual = percentualDaComissao(process.env["SAAS_COMISSAO_PERCENTUAL"]);
  const carteira = process.env["SAAS_ASAAS_WALLET_ID"]?.trim();
  if (!percentual || !carteira) return undefined;
  const academiaId = academiaDoContexto();
  if (!academiaId) return undefined;
  try {
    await chaveDoAsaasOuNull(); // enche o cache
  } catch {
    return undefined;
  }
  if (cache.get(academiaId)?.subconta !== true) return undefined;
  return splitDaPlataforma(percentual, carteira);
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
  /** A conta foi aberta pelo próprio sistema (subconta): a chave não precisa ser colada. */
  subconta: boolean;
  /** O servidor consegue abrir contas (SAAS_ASAAS_API_KEY da conta-mãe). */
  podeCriarSubconta: boolean;
}

export async function statusDoAsaas(): Promise<StatusDoAsaas> {
  const { data } = await (supabaseAdmin as any).from("academia_integracoes").select("publicos").eq("provedor", "asaas").maybeSingle();
  const publicos = (data as { publicos?: { chaveFinal?: string; subconta?: boolean } } | null)?.publicos;
  const proprio = publicos?.chaveFinal ?? null;
  const global = academiaDoContexto() === ACADEMIA_PADRAO_ID && !!process.env["ASAAS_API_KEY"];
  return {
    configurado: proprio !== null || global,
    chaveFinal: proprio,
    usaChaveGlobal: proprio === null && global,
    chaveDeCifragemConfigurada: (segredoMestreDoServidor() ?? "").length >= 32,
    subconta: publicos?.subconta === true,
    podeCriarSubconta: !!process.env["SAAS_ASAAS_API_KEY"],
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

export interface ResultadoDaSubconta {
  /** O webhook foi cadastrado sozinho na subconta. Se false, a tela mostra o token para configurar à mão. */
  webhookAutomatico: boolean;
  tokenDoWebhook: string | null;
  /** E-mail para onde o Asaas manda a ativação da conta (o titular define a senha e envia os documentos lá). */
  emailDeAtivacao: string;
}

interface DepsDaSubconta {
  criarSubconta: typeof AsaasPlataforma.criarSubconta;
  registrarWebhook: typeof AsaasPlataforma.registrarWebhook;
}

/**
 * Abre a conta Asaas da academia do contexto (subconta da conta do dono do SaaS), guarda a chave cifrada na hora (o Asaas só a
 * mostra UMA vez) e tenta cadastrar o webhook dentro da subconta. O dinheiro dos alunos cai nessa conta, nunca na do dono.
 */
export async function criarSubcontaDaAcademia(entrada: EntradaDaSubconta, deps: DepsDaSubconta = AsaasPlataforma): Promise<ResultadoDaSubconta> {
  if (!process.env["SAAS_ASAAS_API_KEY"]) throw new Error("A abertura automática de conta ainda não está disponível. Use a chave de uma conta que você já tem.");
  if ((segredoMestreDoServidor() ?? "").length < 32) throw new Error("O servidor ainda não tem a chave de cifragem dos segredos.");
  const erros = validarSubconta(entrada);
  if (temErrosDaSubconta(erros)) throw new Error(Object.values(erros)[0]!);
  const atual = await statusDoAsaas();
  if (atual.configurado) throw new Error("Esta academia já tem o Asaas configurado.");

  const conta = await deps.criarSubconta(montarSubconta(entrada));

  const token = randomBytes(24).toString("hex");
  const { error } = await (supabaseAdmin as any).from("academia_integracoes").upsert(
    {
      provedor: "asaas",
      segredos_cifrados: cifrar({ apiKey: conta.apiKey }, segredoMestreDoServidor()),
      publicos: { chaveFinal: conta.apiKey.slice(-4), subconta: true, walletId: conta.walletId, contaId: conta.id },
      token_webhook_hash: hashDoToken(token),
      atualizado_em: new Date().toISOString(),
    },
    { onConflict: "academia_id,provedor" },
  );
  if (error) {
    // A conta já existe no Asaas e a chave não volta: registra o id para o suporte recuperar (nunca a chave).
    console.error("[asaas] subconta criada mas não gravada. contaId:", conta.id);
    throw new Error("A conta foi aberta no Asaas, mas não conseguimos salvá-la. Fale com o suporte informando o código " + conta.id + ".");
  }
  limparCacheDeIntegracoes();

  const site = (process.env["PUBLIC_SITE_URL"] ?? "https://www.flowfight.com.br").replace(/\/+$/, "");
  let webhookAutomatico = false;
  try {
    await deps.registrarWebhook(conta.apiKey, montarWebhook({ url: `${site}/api/public/asaas-webhook`, authToken: token, email: entrada.email.trim().toLowerCase() }));
    webhookAutomatico = true;
  } catch (e) {
    console.error("[asaas] não consegui cadastrar o webhook da subconta", conta.id, (e as Error).message.slice(0, 200));
  }
  return { webhookAutomatico, tokenDoWebhook: webhookAutomatico ? null : token, emailDeAtivacao: entrada.email.trim().toLowerCase() };
}

export async function removerAsaas(): Promise<void> {
  const { error } = await (supabaseAdmin as any).from("academia_integracoes").delete().eq("provedor", "asaas");
  if (error) throw error;
  limparCacheDeIntegracoes();
}
