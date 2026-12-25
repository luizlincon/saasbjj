/**
 * Marca pública de UMA academia (nome, logo, cor, contato) exibida nas páginas públicas dela
 * (matrícula, aula experimental, loja, 2ª via, login). Sem marca configurada, cai no FlowFight.
 *
 * Segurança: estes valores vêm do banco e são controlados pelo dono da academia, ou seja, são
 * entrada não confiável para o navegador de qualquer visitante. Tudo passa por aqui antes de
 * renderizar: logo só https (ou caminho local), cor só #rrggbb, WhatsApp só dígitos, textos sem
 * caracteres de controle. Nome/endereço são renderizados como texto pelo React (sem HTML).
 */

export interface MarcaAcademia {
  nome: string;
  slug: string;
  logoUrl: string | null;
  corPrimaria: string | null;
  whatsapp: string | null;
  endereco: string | null;
}

export const MARCA_FLOWFIGHT: MarcaAcademia = {
  nome: "FlowFight Academy",
  slug: "flowfight",
  logoUrl: null,
  corPrimaria: null,
  whatsapp: null,
  endereco: null,
};

const COR_RE = /^#[0-9a-fA-F]{6}$/;

/** Cor primária válida (#rrggbb) ou null. Nunca devolve valor que possa virar CSS arbitrário. */
export function corSegura(bruta: unknown): string | null {
  if (typeof bruta !== "string") return null;
  const cor = bruta.trim();
  return COR_RE.test(cor) ? cor.toLowerCase() : null;
}

/**
 * URL de logo segura ou null: https público sem credenciais, ou caminho local começando com "/"
 * (mas não "//", que o navegador lê como outro domínio). Bloqueia javascript:, data:, http: e
 * qualquer coisa com espaço/aspas/controle.
 */
export function logoSegura(bruta: unknown): string | null {
  if (typeof bruta !== "string") return null;
  const url = bruta.trim();
  // eslint-disable-next-line no-control-regex -- recusar caracteres de controle é o objetivo
  if (!url || url.length > 500 || /[\s<>"'\\]/.test(url) || /[\u0000-\u001f\u007f]/.test(url)) return null;
  if (url.startsWith("/")) {
    // Caminho local: só imagem estática do próprio sistema (nunca /api, serverFn ou rota qualquer).
    if (url.startsWith("//") || url.startsWith("/api/") || url.includes("..")) return null;
    return /\.(png|jpe?g|webp|gif|svg)(\?[^\s]*)?$/i.test(url) ? url : null;
  }
  try {
    const u = new URL(url);
    if (u.protocol !== "https:" || u.username || u.password) return null;
    const host = u.hostname.toLowerCase();
    // Sem IP literal nem nome interno: a logo carrega no navegador de todo visitante e não pode
    // virar sonda da rede local dele nem tracking de host descartável sem domínio.
    if (!host.includes(".") || host === "localhost" || /^\d+\.\d+\.\d+\.\d+$/.test(host) || host.includes(":")) return null;
    if (/\.(local|internal|lan|home|corp)$/.test(host)) return null;
    return u.toString();
  } catch {
    return null;
  }
}

/** WhatsApp só dígitos com código do país (10–15 dígitos) ou null. */
export function whatsappSeguro(bruto: unknown): string | null {
  if (typeof bruto !== "string") return null;
  const d = bruto.replace(/\D/g, "");
  const comPais = d.length === 10 || d.length === 11 ? `55${d}` : d;
  return /^\d{10,15}$/.test(comPais) ? comPais : null;
}

function textoLimpo(bruto: unknown, max: number): string | null {
  if (typeof bruto !== "string") return null;
  // eslint-disable-next-line no-control-regex -- remover caracteres de controle é o objetivo
  const texto = bruto.replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim().slice(0, max);
  return texto || null;
}

/** Linha crua de `academias` -> marca pronta para exibir (qualquer campo inválido vira null). */
export function sanitizarMarca(bruta: Record<string, unknown> | null | undefined): MarcaAcademia | null {
  if (!bruta) return null;
  const nome = textoLimpo(bruta["nome"], 120);
  const slug = textoLimpo(bruta["slug"], 50);
  if (!nome || !slug) return null;
  return {
    nome,
    slug,
    logoUrl: logoSegura(bruta["logo_url"]),
    corPrimaria: corSegura(bruta["cor_primaria"]),
    whatsapp: whatsappSeguro(bruta["whatsapp"]),
    endereco: textoLimpo(bruta["endereco"], 200),
  };
}

export interface EntradaMarca {
  logoUrl: string;
  corPrimaria: string;
  whatsapp: string;
  endereco: string;
}

/** Valida o formulário de marca do dono. Campo vazio = limpar (null). Erro em português, direto. */
export function validarEntradaMarca(
  entrada: EntradaMarca,
): { ok: true; valor: { logo_url: string | null; cor_primaria: string | null; whatsapp: string | null; endereco: string | null } } | { ok: false; erro: string } {
  const logo = entrada.logoUrl.trim();
  if (logo && !logoSegura(logo)) return { ok: false, erro: "A URL da logo precisa ser https:// (ou começar com / para imagem do próprio sistema)." };
  const cor = entrada.corPrimaria.trim();
  if (cor && !corSegura(cor)) return { ok: false, erro: "A cor precisa estar no formato #rrggbb, por exemplo #d71920." };
  const whats = entrada.whatsapp.trim();
  if (whats && !whatsappSeguro(whats)) return { ok: false, erro: "Informe o WhatsApp com DDD, só números." };
  return {
    ok: true,
    valor: {
      logo_url: logo ? logoSegura(logo) : null,
      cor_primaria: cor ? corSegura(cor) : null,
      whatsapp: whats ? whatsappSeguro(whats) : null,
      endereco: (() => { const e = textoLimpo(entrada.endereco, 200); return e && e.length >= 3 ? e : null; })(),
    },
  };
}

/** Link wa.me da academia, ou null sem WhatsApp configurado. */
export function linkWhatsapp(marca: MarcaAcademia | null | undefined): string | null {
  const numero = marca?.whatsapp ? whatsappSeguro(marca.whatsapp) : null;
  return numero ? `https://wa.me/${numero}` : null;
}
