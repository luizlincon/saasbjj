// Server-only. Integrações POR ACADEMIA (hoje: Asaas). Segredos cifrados (AES-256-GCM, chave só no servidor).
// A chave do Asaas de cada academia vem da tabela `academia_integracoes`; só a academia nº 1 (a do dono do SaaS) pode cair na
// chave global do `.env` (`ASAAS_API_KEY`). Qualquer outra sem chave própria FALHA: nunca cobra na conta de outra academia.
import { createHash, randomBytes } from "node:crypto";
import { supabaseAdmin, supabaseAdminBruto } from "@/integrations/supabase/client.server";
import { ACADEMIA_PADRAO_ID } from "@/lib/academia";
import { academiaDoContexto } from "@/lib/tenant.server";
import { recebePelaPlataforma } from "@/services/recebimento.server";
import { cifrar, decifrar } from "@/services/trafego-pago.server";
import { AsaasPlataforma } from "@/lib/payments/asaas-plataforma.server";
import { montarSubconta, montarWebhook, percentualDaComissao, splitDaPlataforma, temErrosDaSubconta, validarSubconta, type EntradaDaSubconta } from "@/lib/subconta-asaas";

export const ASAAS_NAO_CONFIGURADO = "Os pagamentos desta academia ainda não estão ativos. Peça ao dono para cadastrar os dados de recebimento em Configurações.";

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
  // Sem contexto NÃO cai na chave global: caminho sem academia cobraria na conta da academia nº 1 (P0).
  if (!academiaId) return null;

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
  // Recebimento pelo FlowFight: o dono cadastrou a chave Pix, então cobra na conta da plataforma e recebe por repasse.
  if (!chave && (await recebePelaPlataforma())) chave = process.env["ASAAS_API_KEY"] ?? null;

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
    configurado: proprio !== null || global || (await recebePelaPlataforma()),
    chaveFinal: proprio,
    usaChaveGlobal: proprio === null && global,
    chaveDeCifragemConfigurada: (segredoMestreDoServidor() ?? "").length >= 32,
    subconta: publicos?.subconta === true,
    podeCriarSubconta: !!process.env["SAAS_ASAAS_API_KEY"],
  };
}

interface DepsSalvarAsaas {
  registrarWebhook?: typeof AsaasPlataforma.registrarWebhook;
  emailDoWebhook?: string;
}

/**
 * Guarda a chave do Asaas da academia (cifrada) e gera um token NOVO para o webhook, devolvido UMA vez.
 * Preserva os dados públicos existentes (subconta/walletId/contaId: apagar o walletId matava a comissão).
 * Se é subconta, cadastra o webhook com o token novo no Asaas ANTES de gravar o hash: se falhar, o token
 * antigo continua valendo (antes o token trocava aqui e o webhook antigo passava a dar 401 em silêncio).
 * Chave própria (não subconta): o token devolvido precisa ser colado no painel do Asaas pela academia.
 */
export async function salvarAsaas(apiKey: string, deps: DepsSalvarAsaas = {}): Promise<{ tokenDoWebhook: string }> {
  const chave = apiKey.trim();
  if (chave.length < 20 || chave.length > 400 || /\s/.test(chave)) throw new Error("Chave do Asaas inválida.");
  const { data: existente, error: eLeitura } = await (supabaseAdmin as any).from("academia_integracoes").select("publicos").eq("provedor", "asaas").maybeSingle();
  if (eLeitura) throw eLeitura;
  const publicosAntigos = ((existente as { publicos?: Record<string, unknown> } | null)?.publicos ?? {}) as Record<string, unknown>;
  if (publicosAntigos["subcontaCriandoEm"] && !publicosAntigos["chaveFinal"]) {
    throw new Error("A abertura da conta Asaas está em andamento. Aguarde alguns minutos e tente de novo.");
  }
  const token = randomBytes(24).toString("hex");
  if (publicosAntigos["subconta"] === true) {
    const site = (process.env["PUBLIC_SITE_URL"] ?? "https://www.flowfight.com.br").replace(/\/+$/, "");
    const registrar = deps.registrarWebhook ?? AsaasPlataforma.registrarWebhook;
    await registrar(chave, montarWebhook({ url: `${site}/api/public/asaas-webhook`, authToken: token, email: deps.emailDoWebhook ?? "contato@flowfight.com.br" }));
  }
  const { error } = await (supabaseAdmin as any).from("academia_integracoes").upsert(
    {
      provedor: "asaas",
      segredos_cifrados: cifrar({ apiKey: chave }, segredoMestreDoServidor()),
      publicos: { ...publicosAntigos, chaveFinal: chave.slice(-4) },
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
const subcontasEmAndamento = new Map<string, Promise<unknown>>();

export async function criarSubcontaDaAcademia(entrada: EntradaDaSubconta, deps: DepsDaSubconta = AsaasPlataforma): Promise<ResultadoDaSubconta> {
  const academiaId = academiaDoContexto();
  if (!academiaId) throw new Error("Academia não identificada para abrir a conta Asaas.");
  const anterior = subcontasEmAndamento.get(academiaId) ?? Promise.resolve();
  const minha = anterior.catch(() => undefined).then(() => criarSubcontaSemTrava(entrada, deps));
  subcontasEmAndamento.set(academiaId, minha);
  try {
    return await minha;
  } finally {
    if (subcontasEmAndamento.get(academiaId) === minha) subcontasEmAndamento.delete(academiaId);
  }
}

async function criarSubcontaSemTrava(entrada: EntradaDaSubconta, deps: DepsDaSubconta): Promise<ResultadoDaSubconta> {
  if (!process.env["SAAS_ASAAS_API_KEY"]) throw new Error("A abertura automática de conta ainda não está disponível. Use a chave de uma conta que você já tem.");
  if ((segredoMestreDoServidor() ?? "").length < 32) throw new Error("O servidor ainda não tem a chave de cifragem dos segredos.");
  const erros = validarSubconta(entrada);
  if (temErrosDaSubconta(erros)) throw new Error(Object.values(erros)[0]!);
  const atual = await statusDoAsaas();
  if (atual.configurado) throw new Error("Esta academia já tem o Asaas configurado.");

  // Claim no banco (vale entre processos): linha-placeholder com a hora da tentativa. Duplo clique/retry
  // concorrente enxerga o claim e recusa; claim velho (>15 min, processo caiu) pode ser assumido.
  const claimEm = new Date().toISOString();
  const { error: eClaim } = await (supabaseAdmin as any)
    .from("academia_integracoes")
    .insert({ provedor: "asaas", publicos: { subcontaCriandoEm: claimEm }, atualizado_em: claimEm });
  if (eClaim) {
    if ((eClaim as { code?: string }).code !== "23505") throw eClaim;
    const { data: linha } = await (supabaseAdmin as any).from("academia_integracoes").select("publicos, atualizado_em").eq("provedor", "asaas").maybeSingle();
    const pub = ((linha as { publicos?: Record<string, unknown> } | null)?.publicos ?? {}) as Record<string, unknown>;
    if (pub["chaveFinal"]) throw new Error("Esta academia já tem o Asaas configurado.");
    const desde = typeof pub["subcontaCriandoEm"] === "string" ? new Date(pub["subcontaCriandoEm"]).getTime() : 0;
    if (Date.now() - desde < 15 * 60_000) throw new Error("A abertura da conta Asaas já está em andamento. Aguarde alguns minutos.");
    const { data: assumiu, error: eAssumir } = await (supabaseAdmin as any)
      .from("academia_integracoes")
      .update({ publicos: { subcontaCriandoEm: claimEm }, atualizado_em: claimEm })
      .eq("provedor", "asaas")
      .eq("atualizado_em", (linha as { atualizado_em?: string } | null)?.atualizado_em)
      .select("provedor");
    if (eAssumir) throw eAssumir;
    if (Array.isArray(assumiu) && assumiu.length === 0) throw new Error("A abertura da conta Asaas já está em andamento. Aguarde alguns minutos.");
  }

  let conta: Awaited<ReturnType<DepsDaSubconta["criarSubconta"]>>;
  try {
    conta = await deps.criarSubconta(montarSubconta(entrada));
  } catch (e) {
    // Libera o claim (só o nosso) para a academia poder tentar de novo.
    await (supabaseAdmin as any).from("academia_integracoes").delete().eq("provedor", "asaas").eq("publicos->>subcontaCriandoEm", claimEm);
    throw e;
  }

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

interface DepsRemoverAsaas {
  listarWebhooks?: typeof AsaasPlataforma.listarWebhooks;
  deletarWebhook?: typeof AsaasPlataforma.deletarWebhook;
}

/**
 * Remove a integração. Se é subconta, apaga antes os webhooks dela que apontam para cá: sem isso a subconta
 * continuava mandando evento com token que não existe mais aqui (401 e pagamento perdido em silêncio).
 * Se não conseguir limpar, NÃO apaga a integração (dá para tentar de novo).
 */
export async function removerAsaas(deps: DepsRemoverAsaas = {}): Promise<void> {
  const { data: linha, error: eLeitura } = await (supabaseAdmin as any)
    .from("academia_integracoes")
    .select("segredos_cifrados, publicos")
    .eq("provedor", "asaas")
    .maybeSingle();
  if (eLeitura) throw eLeitura;
  const publicos = ((linha as { publicos?: Record<string, unknown> } | null)?.publicos ?? {}) as Record<string, unknown>;
  const cifrado = (linha as { segredos_cifrados?: string | null } | null)?.segredos_cifrados;
  if (publicos["subconta"] === true && cifrado) {
    const chave = decifrar(cifrado, segredoMestreDoServidor())["apiKey"];
    if (chave) {
      const listar = deps.listarWebhooks ?? AsaasPlataforma.listarWebhooks;
      const deletar = deps.deletarWebhook ?? AsaasPlataforma.deletarWebhook;
      const webhooks = await listar(chave);
      for (const w of webhooks.filter((x) => (x.url ?? "").endsWith("/api/public/asaas-webhook"))) {
        await deletar(chave, w.id);
      }
    }
  }
  const { error } = await (supabaseAdmin as any).from("academia_integracoes").delete().eq("provedor", "asaas");
  if (error) throw error;
  limparCacheDeIntegracoes();
}
