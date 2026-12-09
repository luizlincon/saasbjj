/**
 * Eventos de conversão do Meta (Pixel no navegador + API de Conversões no servidor). Regras puras: sem banco, sem rede, sem segredo.
 *
 * O MESMO evento chega ao Meta por dois caminhos (navegador e servidor) e o Meta junta os dois pelo `event_id`: por isso o id é
 * determinístico (`idDoEvento`) e vale nos dois lados. Dado pessoal só sai do servidor, normalizado e com hash (SHA-256), como o Meta exige.
 */

export type NomeDoEvento = "Lead" | "InitiateCheckout" | "Purchase";

/** Dados de rastreio que o navegador manda junto com um formulário. Tudo opcional e tudo sanitizado no servidor. */
export interface RastreioDoNavegador {
  eventId?: string;
  fbp?: string;
  fbc?: string;
  url?: string;
  utm_source?: string;
  utm_medium?: string;
  utm_campaign?: string;
  utm_content?: string;
  utm_term?: string;
}

export const CAMPOS_UTM = ["utm_source", "utm_medium", "utm_campaign", "utm_content", "utm_term"] as const;

const ID_EVENTO = /^[A-Za-z0-9:_-]{8,80}$/;
const FBP = /^fb\.\d\.\d{10,13}\.\d{5,20}$/;
const FBC = /^fb\.\d\.\d{10,13}\.[A-Za-z0-9_-]{8,200}$/;

/** Id do evento: igual no navegador e no servidor. `chave` é o id do que aconteceu (experimental, matrícula). */
export function idDoEvento(nome: NomeDoEvento, chave: string): string {
  return `${nome.toLowerCase()}:${chave}`;
}

/** `fbc` a partir do `fbclid` da URL (formato do Meta: fb.1.<ms>.<fbclid>). */
export function fbcDeFbclid(fbclid: string | null | undefined, agoraMs: number): string | null {
  const v = (fbclid ?? "").trim();
  if (!/^[A-Za-z0-9_-]{8,200}$/.test(v)) return null;
  return `fb.1.${agoraMs}.${v}`;
}

const texto = (v: unknown, max: number): string | undefined => {
  if (typeof v !== "string") return undefined;
  const t = v.replace(/[\r\n\t]/g, " ").trim().slice(0, max);
  return t || undefined;
};

/** Aceita só o que tem o formato certo. Lixo vira "sem dado": o rastreio nunca derruba um cadastro. */
export function limparRastreio(bruto: unknown): RastreioDoNavegador {
  if (!bruto || typeof bruto !== "object") return {};
  const b = bruto as Record<string, unknown>;
  const r: RastreioDoNavegador = {};
  const eventId = texto(b["eventId"], 80);
  if (eventId && ID_EVENTO.test(eventId)) r.eventId = eventId;
  const fbp = texto(b["fbp"], 80);
  if (fbp && FBP.test(fbp)) r.fbp = fbp;
  const fbc = texto(b["fbc"], 240);
  if (fbc && FBC.test(fbc)) r.fbc = fbc;
  const url = texto(b["url"], 500);
  if (url && /^https?:\/\//i.test(url)) r.url = url.split("#")[0]!;
  for (const c of CAMPOS_UTM) {
    const v = texto(b[c], 120);
    if (v) r[c] = v;
  }
  return r;
}

// ------------------------------------------------------------------------------------------------ dados do usuário

const semAcento = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "");

export function normalizarEmail(v: string | null | undefined): string | null {
  const e = (v ?? "").trim().toLowerCase();
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e) ? e : null;
}

/** Telefone brasileiro só com dígitos e DDI 55 (formato do Meta). 10 ou 11 dígitos ganham o 55; já com 55 fica como está. */
export function normalizarTelefone(v: string | null | undefined): string | null {
  const d = (v ?? "").replace(/\D/g, "");
  if (d.length === 10 || d.length === 11) return `55${d}`;
  if ((d.length === 12 || d.length === 13) && d.startsWith("55")) return d;
  return null;
}

/** Nome em minúsculas e sem acento (o Meta pede assim antes do hash). */
export function normalizarNome(v: string | null | undefined): string | null {
  const n = semAcento((v ?? "").toLowerCase()).replace(/[^a-z\s'-]/g, "").replace(/\s+/g, " ").trim();
  return n || null;
}

export function primeiroEUltimoNome(completo: string | null | undefined): { fn: string | null; ln: string | null } {
  const partes = (normalizarNome(completo) ?? "").split(" ").filter(Boolean);
  if (partes.length === 0) return { fn: null, ln: null };
  return { fn: partes[0]!, ln: partes.length > 1 ? partes[partes.length - 1]! : null };
}

export interface PessoaDoEvento {
  email?: string | null | undefined;
  telefone?: string | null | undefined;
  nome?: string | null | undefined;
  /** Id interno (aluno, lead): ajuda o Meta a ligar a mesma pessoa em eventos diferentes. */
  idExterno?: string | null | undefined;
}

export interface ContextoDoEvento {
  ip?: string | null | undefined;
  userAgent?: string | null | undefined;
  fbp?: string | undefined;
  fbc?: string | undefined;
}

export interface EventoDoMeta {
  nome: NomeDoEvento;
  eventId: string;
  /** Segundos (Unix). */
  tempo: number;
  url?: string | undefined;
  pessoa: PessoaDoEvento;
  contexto: ContextoDoEvento;
  valor?: number | undefined;
  /** Dados extras do evento (nunca dado pessoal). */
  extras?: Record<string, string | number | boolean> | undefined;
}

/**
 * Monta o corpo do evento da API de Conversões. `hash` é injetado (SHA-256 no servidor) para esta função continuar pura.
 * Campo sem dado é omitido: o Meta prefere ausente a vazio.
 */
export function montarEventoDaApi(e: EventoDoMeta, hash: (v: string) => string): Record<string, unknown> {
  const em = normalizarEmail(e.pessoa.email);
  const ph = normalizarTelefone(e.pessoa.telefone);
  const { fn, ln } = primeiroEUltimoNome(e.pessoa.nome);
  const userData: Record<string, unknown> = { country: [hash("br")] };
  if (em) userData["em"] = [hash(em)];
  if (ph) userData["ph"] = [hash(ph)];
  if (fn) userData["fn"] = [hash(fn)];
  if (ln) userData["ln"] = [hash(ln)];
  if (e.pessoa.idExterno) userData["external_id"] = [hash(e.pessoa.idExterno)];
  if (e.contexto.ip) userData["client_ip_address"] = e.contexto.ip;
  if (e.contexto.userAgent) userData["client_user_agent"] = e.contexto.userAgent.slice(0, 400);
  if (e.contexto.fbp) userData["fbp"] = e.contexto.fbp;
  if (e.contexto.fbc) userData["fbc"] = e.contexto.fbc;

  const custom: Record<string, unknown> = { ...(e.extras ?? {}) };
  if (e.valor !== undefined && Number.isFinite(e.valor)) {
    custom["value"] = Math.round(e.valor * 100) / 100;
    custom["currency"] = "BRL";
  }

  return {
    event_name: e.nome,
    event_time: Math.floor(e.tempo),
    event_id: e.eventId,
    action_source: "website",
    ...(e.url ? { event_source_url: e.url } : {}),
    user_data: userData,
    ...(Object.keys(custom).length ? { custom_data: custom } : {}),
  };
}

/** O Meta guarda o evento por até 7 dias; mais antigo que isso é recusado. */
export function eventoAindaValeNoMeta(tempoSeg: number, agoraMs: number): boolean {
  return agoraMs / 1000 - tempoSeg < 7 * 24 * 3600 - 3600;
}
