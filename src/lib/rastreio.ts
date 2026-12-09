// Rastreio no navegador (tráfego pago): guarda de onde a pessoa veio (clique do anúncio e UTM) por 90 dias neste aparelho, monta o
// pacote que vai junto do formulário e dispara os eventos do Pixel do Meta. Só memória do navegador: o servidor sanitiza tudo
// (`limparRastreio`) e nada daqui decide dinheiro ou acesso. Sem armazenamento/cookie, o rastreio vale só para a visita.
import { CAMPOS_UTM, fbcDeFbclid, type NomeDoEvento, type RastreioDoNavegador } from "@/lib/meta-eventos";

const CHAVE = "progressive:rastreio";
const VALIDADE_MS = 90 * 24 * 3_600_000;

/** Páginas públicas em que o Pixel roda. Área logada e administração ficam FORA de propósito (dado de aluno não vai ao Meta). */
export function paginaTemPixel(caminho: string): boolean {
  return caminho === "/" || /^\/(matricula|aula-experimental|loja|cartaz-matricula)(\/|$)/.test(caminho);
}

type Armazenamento = Pick<Storage, "getItem" | "setItem" | "removeItem">;
const armazenamento = (): Armazenamento | null => {
  try {
    return typeof localStorage === "undefined" ? null : localStorage;
  } catch {
    return null;
  }
};

interface Guardado extends Partial<Record<(typeof CAMPOS_UTM)[number], string>> {
  fbc?: string;
  ate: number;
}

/** Lê a URL da visita e guarda UTM/clique do anúncio. Chegou com parâmetro novo = o mais recente vence. */
export function capturarOrigem(url: string, agora = Date.now(), loja: Armazenamento | null = armazenamento()): boolean {
  let busca: URLSearchParams;
  try {
    busca = new URL(url).searchParams;
  } catch {
    return false;
  }
  const novo: Guardado = { ate: agora + VALIDADE_MS };
  let temAlgo = false;
  for (const c of CAMPOS_UTM) {
    const v = busca.get(c)?.trim().slice(0, 120);
    if (v) {
      novo[c] = v;
      temAlgo = true;
    }
  }
  const fbc = fbcDeFbclid(busca.get("fbclid"), agora);
  if (fbc) {
    novo.fbc = fbc;
    temAlgo = true;
  }
  if (!temAlgo) return false;
  if (loja) {
    try {
      loja.setItem(CHAVE, JSON.stringify(novo));
    } catch {
      /* sem espaço/bloqueado: ignora */
    }
  }
  return true; // a visita chegou com origem (mesmo que o aparelho não guarde nada)
}

function lerGuardado(agora: number, loja: Armazenamento | null): Guardado | null {
  if (!loja) return null;
  try {
    const bruto = loja.getItem(CHAVE);
    if (!bruto) return null;
    const g = JSON.parse(bruto) as Guardado;
    if (typeof g.ate !== "number" || g.ate < agora) {
      loja.removeItem(CHAVE);
      return null;
    }
    return g;
  } catch {
    return null;
  }
}

export function lerCookie(nome: string, cookies: string = typeof document === "undefined" ? "" : document.cookie): string | undefined {
  for (const parte of cookies.split(";")) {
    const [k, ...v] = parte.trim().split("=");
    if (k === nome) return decodeURIComponent(v.join("="));
  }
  return undefined;
}

/** Id novo do evento (o mesmo vai ao Pixel e, junto do formulário, ao servidor, para o Meta juntar os dois). */
export function novoIdDeEvento(nome: NomeDoEvento, sorteio: () => string = () => crypto.randomUUID()): string {
  return `${nome.toLowerCase()}:${sorteio()}`;
}

/** Pacote de rastreio para mandar junto do formulário. Nunca lança: sem navegador/armazenamento, vai vazio. */
export function montarRastreio(eventId?: string, agora = Date.now()): RastreioDoNavegador {
  try {
    const g = lerGuardado(agora, armazenamento());
    const r: RastreioDoNavegador = eventId ? { eventId } : {};
    if (typeof location !== "undefined") r.url = location.href.split("#")[0]!;
    const fbp = lerCookie("_fbp");
    const fbc = lerCookie("_fbc") ?? g?.fbc;
    if (fbp) r.fbp = fbp;
    if (fbc) r.fbc = fbc;
    for (const c of CAMPOS_UTM) if (g?.[c]) r[c] = g[c]!;
    return r;
  } catch {
    return eventId ? { eventId } : {};
  }
}

declare global {
  interface Window {
    fbq?: ((...args: unknown[]) => void) & { callMethod?: unknown; queue?: unknown[]; loaded?: boolean; version?: string; push?: unknown };
    _fbq?: Window["fbq"];
  }
}

/** Dispara um evento do Pixel (se estiver carregado). O `eventID` é o mesmo mandado ao servidor: o Meta não conta duas vezes. */
export function dispararPixel(nome: NomeDoEvento, eventId: string, extras?: Record<string, string | number>): void {
  try {
    window.fbq?.("track", nome, extras ?? {}, { eventID: eventId });
  } catch {
    /* o pixel nunca atrapalha o cadastro */
  }
}

/** Carrega o código oficial do Pixel (só no navegador, uma vez) e registra a visita. */
export function iniciarPixel(pixelId: string): void {
  if (typeof window === "undefined" || !/^\d{5,20}$/.test(pixelId)) return;
  if (!window.fbq) {
    const fbq = function (this: unknown, ...args: unknown[]) {
      const f = fbq as unknown as { callMethod?: (...a: unknown[]) => void; queue: unknown[] };
      if (f.callMethod) f.callMethod(...args);
      else f.queue.push(args);
    } as unknown as NonNullable<Window["fbq"]>;
    (fbq as unknown as { push: unknown }).push = fbq;
    fbq.loaded = true;
    fbq.version = "2.0";
    fbq.queue = [];
    window.fbq = fbq;
    window._fbq = fbq;
    const s = document.createElement("script");
    s.async = true;
    s.src = "https://connect.facebook.net/en_US/fbevents.js";
    document.head.appendChild(s);
    window.fbq("init", pixelId);
  }
}

export function registrarVisita(): void {
  try {
    window.fbq?.("track", "PageView");
  } catch {
    /* ignora */
  }
}
