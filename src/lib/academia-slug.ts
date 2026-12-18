// Navegador + servidor (sem dependências de servidor). A academia de páginas PÚBLICAS vem do endereço da própria academia:
// `?a=<slug>` no link (QR do cartaz, link da loja/aula experimental). O navegador guarda o slug num cookie, e é ele que vai
// junto das chamadas ao servidor. O servidor SÓ usa isso para visitante SEM login (usuário logado usa a academia dele).
import { slugValido } from "@/lib/academia";

export const COOKIE_ACADEMIA = "academia";
export const PARAM_ACADEMIA = "a";
const TRINTA_DIAS_S = 30 * 24 * 3600;

/** Slug válido (minúsculo, sem espaços) ou null. Nunca confie no que vem do navegador sem passar por aqui. */
export function slugDaAcademiaOuNull(bruto: string | null | undefined): string | null {
  const s = bruto?.trim().toLowerCase();
  return s && slugValido(s) ? s : null;
}

/** Slug pedido pela requisição: cabeçalho `x-academia`, depois `?a=` da URL, depois o cookie. */
export function slugDaRequisicao(url: string, cabecalho: string | null, cookie: string | null): string | null {
  const doCabecalho = slugDaAcademiaOuNull(cabecalho);
  if (doCabecalho) return doCabecalho;
  try {
    const daUrl = slugDaAcademiaOuNull(new URL(url, "http://x").searchParams.get(PARAM_ACADEMIA));
    if (daUrl) return daUrl;
  } catch {
    /* URL inválida: segue para o cookie */
  }
  const par = (cookie ?? "").split(";").map((p) => p.trim()).find((p) => p.startsWith(`${COOKIE_ACADEMIA}=`));
  return slugDaAcademiaOuNull(par ? decodeURIComponent(par.slice(COOKIE_ACADEMIA.length + 1)) : null);
}

/** Texto do `document.cookie` que guarda o slug por 30 dias. */
export function cookieDaAcademia(slug: string): string {
  return `${COOKIE_ACADEMIA}=${encodeURIComponent(slug)}; Path=/; Max-Age=${TRINTA_DIAS_S}; SameSite=Lax`;
}

/** Acrescenta `?a=<slug>` a um caminho/URL (para links que a academia divulga). */
export function comSlugDaAcademia(endereco: string, slug: string): string {
  const [semAncora, ancora = ""] = endereco.split("#");
  const separador = semAncora!.includes("?") ? "&" : "?";
  return `${semAncora}${separador}${PARAM_ACADEMIA}=${encodeURIComponent(slug)}${ancora ? `#${ancora}` : ""}`;
}

/** Navegador: se a URL tem `?a=<slug>` válido, guarda o cookie. Devolve o slug guardado (ou null). */
export function guardarSlugDaUrl(doc: Pick<Document, "cookie">, busca: string): string | null {
  const slug = slugDaAcademiaOuNull(new URLSearchParams(busca).get(PARAM_ACADEMIA));
  if (slug) doc.cookie = cookieDaAcademia(slug);
  return slug;
}
