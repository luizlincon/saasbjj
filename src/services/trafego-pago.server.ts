import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { mascarar, situacaoDaConexao, validarEnvio, type Plataforma, type SituacaoDaConexao } from "@/lib/trafego-pago";

/**
 * Conexão do tráfego pago (Meta e Google). Só servidor.
 * Segredos: cifrados com AES-256-GCM, chave derivada de `TRAFEGO_CRYPTO_KEY` (mín. 32 caracteres, só no .env do servidor).
 * Sem a chave configurada, NADA é gravado: melhor recusar do que guardar token em claro.
 */

type Linha = any;

/** Versões das APIs: as plataformas aposentam versões antigas, então dá para trocar por ambiente sem novo deploy de código. */
const VERSAO_META = process.env["META_GRAPH_VERSION"] || "v23.0";
const VERSAO_GOOGLE = process.env["GOOGLE_ADS_API_VERSION"] || "v21";

export const CHAVE_AUSENTE = "A chave de cifragem do servidor (TRAFEGO_CRYPTO_KEY) não está configurada. Peça ao responsável técnico.";

function chaveDe(segredo: string | undefined): Buffer | null {
  if (!segredo || segredo.length < 32) return null;
  return createHash("sha256").update(segredo).digest();
}

export function cifrar(segredos: Record<string, string>, segredoMestre: string | undefined): string {
  const chave = chaveDe(segredoMestre);
  if (!chave) throw new Error(CHAVE_AUSENTE);
  const iv = randomBytes(12);
  const c = createCipheriv("aes-256-gcm", chave, iv);
  const dados = Buffer.concat([c.update(JSON.stringify(segredos), "utf8"), c.final()]);
  return ["v1", iv.toString("base64"), c.getAuthTag().toString("base64"), dados.toString("base64")].join(".");
}

export function decifrar(texto: string | null | undefined, segredoMestre: string | undefined): Record<string, string> {
  if (!texto) return {};
  const chave = chaveDe(segredoMestre);
  if (!chave) throw new Error(CHAVE_AUSENTE);
  const [versao, iv, tag, dados] = texto.split(".");
  if (versao !== "v1" || !iv || !tag || !dados) throw new Error("Segredo guardado em formato desconhecido.");
  const d = createDecipheriv("aes-256-gcm", chave, Buffer.from(iv, "base64"));
  d.setAuthTag(Buffer.from(tag, "base64"));
  const claro = Buffer.concat([d.update(Buffer.from(dados, "base64")), d.final()]).toString("utf8");
  return JSON.parse(claro) as Record<string, string>;
}

export interface ConexaoParaTela {
  plataforma: Plataforma;
  situacao: SituacaoDaConexao;
  publicos: Record<string, string>;
  /** Para cada segredo guardado, só a máscara. Nunca o valor. */
  segredos: Record<string, string>;
  teste: { ok: boolean | null; em: string | null; mensagem: string | null };
}

export interface DepsTrafego {
  supabase: SupabaseClient;
  segredoMestre: string | undefined;
  fetchFn?: typeof fetch;
  userId?: string;
  agora?: () => Date;
}

function paraTela(plataforma: Plataforma, l: Linha | null): ConexaoParaTela {
  const publicos = (l?.publicos ?? {}) as Record<string, string>;
  const chaves: string[] = l?.segredos_chaves ?? [];
  const finais = (l?.segredos_finais ?? {}) as Record<string, string>;
  const segredos: Record<string, string> = {};
  for (const k of chaves) segredos[k] = finais[k] ? `••••••••${finais[k]}` : mascarar("");
  return {
    plataforma,
    situacao: situacaoDaConexao(plataforma, { publicos: Object.keys(publicos), segredos: chaves }, { ok: l?.teste_ok ?? null }),
    publicos,
    segredos,
    teste: { ok: l?.teste_ok ?? null, em: l?.teste_em ?? null, mensagem: l?.teste_mensagem ?? null },
  };
}

export async function listarConexoes(deps: DepsTrafego): Promise<{ conexoes: ConexaoParaTela[]; chaveConfigurada: boolean }> {
  const { data, error } = await deps.supabase.from("trafego_conexoes").select("plataforma, publicos, segredos_chaves, segredos_finais, teste_ok, teste_em, teste_mensagem");
  if (error) throw new Error("Não consegui carregar as conexões. A migration 20261206100000_trafego_pago foi aplicada?");
  const porPlataforma = new Map((data ?? []).map((l: Linha) => [l["plataforma"], l]));
  return {
    chaveConfigurada: !!chaveDe(deps.segredoMestre),
    conexoes: (["meta", "google"] as const).map((p) => paraTela(p, (porPlataforma.get(p) as Linha | undefined) ?? null)),
  };
}

export type ResultadoSalvar = { ok: true; conexao: ConexaoParaTela } | { ok: false; erros: Record<string, string> };

export async function salvarConexao(deps: DepsTrafego, plataforma: Plataforma, entrada: Record<string, string | undefined>): Promise<ResultadoSalvar> {
  if (!chaveDe(deps.segredoMestre)) throw new Error(CHAVE_AUSENTE);
  const { data: atual } = await deps.supabase.from("trafego_conexoes").select("*").eq("plataforma", plataforma).maybeSingle();
  const linha = (atual ?? null) as Linha | null;
  const jaGuardados: string[] = linha?.segredos_chaves ?? [];
  const v = validarEnvio(plataforma, entrada, jaGuardados);
  if (!v.ok) return { ok: false, erros: v.erros };

  // Mantém os segredos que não foram reenviados.
  const antigos = decifrar(linha?.segredos_cifrados, deps.segredoMestre);
  const segredos = { ...antigos, ...v.segredos };
  const finais = { ...((linha?.segredos_finais ?? {}) as Record<string, string>) };
  for (const [k, valor] of Object.entries(v.segredos)) finais[k] = valor.slice(-4);

  const nova = {
    plataforma,
    publicos: v.publicos,
    segredos_cifrados: Object.keys(segredos).length ? cifrar(segredos, deps.segredoMestre) : null,
    segredos_chaves: Object.keys(segredos),
    segredos_finais: finais,
    // Dados mudaram: o teste anterior não vale mais.
    teste_ok: null,
    teste_em: null,
    teste_mensagem: null,
    atualizado_por: deps.userId ?? null,
    updated_at: (deps.agora ?? (() => new Date()))().toISOString(),
  };
  const { error } = await deps.supabase.from("trafego_conexoes").upsert(nova, { onConflict: "academia_id,plataforma" });
  if (error) throw new Error("Não consegui salvar a conexão.");
  return { ok: true, conexao: paraTela(plataforma, nova) };
}

export async function removerConexao(deps: DepsTrafego, plataforma: Plataforma): Promise<void> {
  const { error } = await deps.supabase.from("trafego_conexoes").delete().eq("plataforma", plataforma);
  if (error) throw new Error("Não consegui remover a conexão.");
}

export type ResultadoTeste = { ok: boolean; mensagem: string };

async function testarMeta(publicos: Record<string, string>, segredos: Record<string, string>, f: typeof fetch): Promise<ResultadoTeste> {
  const url = `https://graph.facebook.com/${VERSAO_META}/${encodeURIComponent(publicos["conta_anuncios"] ?? "")}?fields=name,account_status,currency`;
  const r = await f(url, { headers: { Authorization: `Bearer ${segredos["token"]}` }, signal: AbortSignal.timeout(10_000) });
  const j = (await r.json().catch(() => ({}))) as { name?: string; error?: { message?: string } };
  if (!r.ok) return { ok: false, mensagem: `O Meta recusou: ${j.error?.message ?? `erro ${r.status}`}` };
  return { ok: true, mensagem: `Conectado à conta "${j.name ?? publicos["conta_anuncios"]}".` };
}

async function testarGoogle(publicos: Record<string, string>, segredos: Record<string, string>, f: typeof fetch): Promise<ResultadoTeste> {
  const tk = await f("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ client_id: publicos["client_id"] ?? "", client_secret: segredos["client_secret"] ?? "", refresh_token: segredos["refresh_token"] ?? "", grant_type: "refresh_token" }),
    signal: AbortSignal.timeout(10_000),
  });
  const tj = (await tk.json().catch(() => ({}))) as { access_token?: string; error_description?: string; error?: string };
  if (!tk.ok || !tj.access_token) return { ok: false, mensagem: `O Google recusou as credenciais: ${tj.error_description ?? tj.error ?? `erro ${tk.status}`}` };
  const r = await f(`https://googleads.googleapis.com/${VERSAO_GOOGLE}/customers/${publicos["customer_id"]}/googleAds:searchStream`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${tj.access_token}`,
      "developer-token": segredos["developer_token"] ?? "",
      ...(publicos["login_customer_id"] ? { "login-customer-id": publicos["login_customer_id"] } : {}),
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ query: "SELECT customer.descriptive_name FROM customer LIMIT 1" }),
    signal: AbortSignal.timeout(10_000),
  });
  const j = (await r.json().catch(() => null)) as any;
  if (!r.ok) return { ok: false, mensagem: `O Google Ads recusou: ${j?.error?.message ?? `erro ${r.status}`}` };
  return { ok: true, mensagem: `Conectado à conta ${publicos["customer_id"]}.` };
}

/** Chama a API da plataforma com o que está guardado e registra o resultado. Nunca devolve segredo na mensagem. */
export async function testarConexao(deps: DepsTrafego, plataforma: Plataforma): Promise<ResultadoTeste> {
  const { data } = await deps.supabase.from("trafego_conexoes").select("*").eq("plataforma", plataforma).maybeSingle();
  const linha = (data ?? null) as Linha | null;
  const tela = paraTela(plataforma, linha);
  if (tela.situacao === "nao_configurada" || tela.situacao === "incompleta") return { ok: false, mensagem: "Preencha todos os campos obrigatórios e salve antes de testar." };
  const segredos = decifrar(linha?.segredos_cifrados, deps.segredoMestre);
  const f = deps.fetchFn ?? fetch;
  let r: ResultadoTeste;
  try {
    r = plataforma === "meta" ? await testarMeta(linha?.publicos ?? {}, segredos, f) : await testarGoogle(linha?.publicos ?? {}, segredos, f);
  } catch {
    r = { ok: false, mensagem: `Não consegui falar com ${plataforma === "meta" ? "o Meta" : "o Google"} agora. Tente de novo em instantes.` };
  }
  for (const s of Object.values(segredos)) if (s && r.mensagem.includes(s)) r = { ...r, mensagem: "Falha ao testar a conexão." };
  await deps.supabase
    .from("trafego_conexoes")
    .update({ teste_ok: r.ok, teste_em: (deps.agora ?? (() => new Date()))().toISOString(), teste_mensagem: r.mensagem })
    .eq("plataforma", plataforma);
  return r;
}

