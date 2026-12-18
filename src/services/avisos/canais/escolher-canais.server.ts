import type { CanalEnvio } from "@/lib/avisos/tipos";
import { ACADEMIA_PADRAO_ID } from "@/lib/academia";
import { academiaDoContexto } from "@/lib/tenant.server";
import { configDoEnv } from "./evolution-conexao.server";
import { criarEvolution } from "./evolution.server";
import { criarMeta } from "./meta.server";
import { criarResend } from "./resend.server";

type Env = Record<string, string | undefined>;

export type EstadoWhatsApp = "desligado" | "evolution" | "meta" | "mal_configurado";
export type EstadoEmail = "desligado" | "resend" | "mal_configurado";

const PREFIXO_MODELO_META = "META_TEMPLATE_";

function provedor(env: Env, variavel: string): string {
  return (env[variavel] ?? "").trim().toLowerCase() || "desligado";
}

/** `META_TEMPLATE_ATRASO=atraso_v1` → `{ atraso: "atraso_v1" }`. */
function modelosMeta(env: Env): Record<string, string> {
  const modelos: Record<string, string> = {};
  for (const [nome, valor] of Object.entries(env)) {
    if (nome.startsWith(PREFIXO_MODELO_META) && valor) {
      modelos[nome.slice(PREFIXO_MODELO_META.length).toLowerCase()] = valor;
    }
  }
  return modelos;
}

function avaliarWhatsApp(
  env: Env,
  fetchFn?: typeof fetch,
  academiaId: string | null = academiaDoContexto(),
): { estado: EstadoWhatsApp; canal: CanalEnvio | null } {
  const nome = provedor(env, "WHATSAPP_PROVIDER");
  if (nome === "desligado") return { estado: "desligado", canal: null };

  if (nome === "evolution") {
    // Servidor e chave são da plataforma; cada academia manda pela PRÓPRIA instância (número pareado por ela).
    const cfg = configDoEnv(env, academiaId);
    if (!cfg) return { estado: "mal_configurado", canal: null };
    return { estado: "evolution", canal: criarEvolution(cfg, fetchFn) };
  }

  if (nome === "meta") {
    // A conta da Meta do .env é da academia nº 1: outra academia nunca manda por ela.
    if (academiaId && academiaId !== ACADEMIA_PADRAO_ID) return { estado: "desligado", canal: null };
    const { META_PHONE_NUMBER_ID: phoneNumberId, META_TOKEN: token } = env;
    if (!phoneNumberId || !token) return { estado: "mal_configurado", canal: null };
    return {
      estado: "meta",
      canal: criarMeta({ phoneNumberId, token, modelos: modelosMeta(env) }, fetchFn),
    };
  }

  return { estado: "mal_configurado", canal: null };
}

function avaliarEmail(
  env: Env,
  fetchFn?: typeof fetch,
): { estado: EstadoEmail; canal: CanalEnvio | null } {
  const nome = provedor(env, "EMAIL_PROVIDER");
  if (nome === "desligado") return { estado: "desligado", canal: null };

  if (nome === "resend") {
    const { RESEND_API_KEY: apiKey, EMAIL_FROM: from } = env;
    if (!apiKey || !from) return { estado: "mal_configurado", canal: null };
    return { estado: "resend", canal: criarResend({ apiKey, from }, fetchFn) };
  }

  return { estado: "mal_configurado", canal: null };
}

/** Canal de WhatsApp escolhido por `WHATSAPP_PROVIDER`; `null` se desligado ou mal configurado (esse último é logado). */
export function canalWhatsApp(env: Env, fetchFn?: typeof fetch): CanalEnvio | null {
  const { estado, canal } = avaliarWhatsApp(env, fetchFn);
  if (estado === "mal_configurado")
    console.error("[avisos] WHATSAPP_PROVIDER mal configurado: provedor desligado");
  return canal;
}

/** Canal de e-mail escolhido por `EMAIL_PROVIDER`; `null` se desligado ou mal configurado (esse último é logado). */
export function canalEmail(env: Env, fetchFn?: typeof fetch): CanalEnvio | null {
  const { estado, canal } = avaliarEmail(env, fetchFn);
  if (estado === "mal_configurado")
    console.error("[avisos] EMAIL_PROVIDER mal configurado: provedor desligado");
  return canal;
}

/** Para a tela de administração mostrar o que está ligado. Não loga nem cria canal. */
export function estadoProvedores(env: Env): { whatsapp: EstadoWhatsApp; email: EstadoEmail } {
  return { whatsapp: avaliarWhatsApp(env).estado, email: avaliarEmail(env).estado };
}
