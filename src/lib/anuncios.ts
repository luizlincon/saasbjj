import { z } from "zod";

/** Regras puras dos anúncios do rodapé (a tela e os testes usam estas; o banco repete as travas essenciais). */

export type TipoMidia = "gif" | "video";
export type FormatoAnuncio = "padrao" | "banner";

export const ROTULO_FORMATO: Record<FormatoAnuncio, string> = {
  padrao: "Imagem + título, texto e botão",
  banner: "Banner completo (a imagem já tem o texto)",
};
export type PublicoAnuncio = "todos" | "alunos" | "equipe";

export const ROTULO_PUBLICO: Record<PublicoAnuncio, string> = {
  todos: "Todos os logados",
  alunos: "Alunos e responsáveis",
  equipe: "Equipe (professores e administração)",
};

export interface Anuncio {
  id: string;
  titulo: string;
  texto: string;
  tem_imagem: boolean;
  tem_midia: boolean;
  midia_tipo: TipoMidia | null;
  formato: FormatoAnuncio;
  tem_imagem_celular: boolean;
  link_url: string | null;
  rotulo_link: string | null;
  publico: PublicoAnuncio;
  inicio: string | null;
  fim: string | null;
  ativo: boolean;
  ordem: number;
}

export const LIMITES_ANUNCIO = { titulo: 80, texto: 240, rotuloLink: 30, url: 500 } as const;

/** Imagem do anúncio: JPEG pequeno (data URL) feito no navegador a partir do arquivo enviado. */
export const LIMITE_IMAGEM = 200_000;
export const LADO_MAXIMO_IMAGEM = 900;
export const TIPOS_IMAGEM = ["image/jpeg", "image/png", "image/webp", "image/gif"];
export const TAMANHO_MAXIMO_ARQUIVO = 15 * 1024 * 1024;

export function imagemValida(v: unknown, limite: number = LIMITE_IMAGEM): v is string {
  return typeof v === "string" && v.length <= limite && /^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(v);
}

/**
 * Banner completo: a imagem já traz o texto e ocupa a faixa inteira (a faixa não escreve nada por cima). É larga, por isso
 * o limite de peso é maior, e a versão de celular (opcional) evita texto minúsculo em tela estreita.
 */
export const BANNER = {
  recomendado: { w: 1600, h: 220 },
  celular: { w: 800, h: 400 },
  larguraMinima: 600,
  ladoMaximo: 1600,
  limiteDataUrl: 400_000,
} as const;

/** Confere o banner largo escolhido: recusa o estreito demais e avisa se a proporção foge da faixa. */
export function avaliarBanner(w: number, h: number): { erro: string | null; avisos: string[] } {
  if (!(w > 0) || !(h > 0)) return { erro: "Não consegui ler o tamanho dessa imagem.", avisos: [] };
  if (w < BANNER.larguraMinima) {
    return { erro: `O banner é estreito demais (${w}×${h} px). Use ao menos ${BANNER.larguraMinima} px de largura; o ideal é ${BANNER.recomendado.w}×${BANNER.recomendado.h} px.`, avisos: [] };
  }
  const avisos: string[] = [];
  const p = w / h;
  if (p < 2.5) avisos.push(`Essa imagem é quase quadrada para um banner (${w}×${h} px). Ela vai aparecer inteira, mas a faixa ficará alta. O ideal é ${BANNER.recomendado.w}×${BANNER.recomendado.h} px.`);
  if (p > 12) avisos.push("Essa imagem é muito fina: o texto pode ficar pequeno demais para ler.");
  if (w < 1000) avisos.push(`Imagem de ${w} px de largura: em tela grande pode ficar borrada. O ideal é ${BANNER.recomendado.w} px.`);
  return { erro: null, avisos };
}

/** Versão de celular do banner: precisa ser uma imagem comum, de boa largura. */
export function avaliarBannerCelular(w: number, h: number): { erro: string | null; avisos: string[] } {
  if (!(w > 0) || !(h > 0)) return { erro: "Não consegui ler o tamanho dessa imagem.", avisos: [] };
  if (w < 300) return { erro: `A versão de celular é pequena demais (${w}×${h} px). Use ao menos 300 px de largura; o ideal é ${BANNER.celular.w}×${BANNER.celular.h} px.`, avisos: [] };
  const avisos: string[] = [];
  if (w / h > 3) avisos.push(`Para o celular, uma imagem mais alta lê melhor. O ideal é ${BANNER.celular.w}×${BANNER.celular.h} px (2:1).`);
  return { erro: null, avisos };
}

/** Tamanho final mantendo a proporção: o lado maior nunca passa de `max` e nada é ampliado. */
export function dimensoesAlvo(w: number, h: number, max = LADO_MAXIMO_IMAGEM): { w: number; h: number } {
  if (!(w > 0) || !(h > 0)) return { w: 0, h: 0 };
  const f = Math.min(1, max / Math.max(w, h));
  return { w: Math.max(1, Math.round(w * f)), h: Math.max(1, Math.round(h * f)) };
}

/**
 * Mídia animada do anúncio (estilo "trailer"): GIF ou vídeo curto, que toca mudo e em repetição. O vídeo é guardado como veio
 * (o navegador não transcodifica), por isso o limite de peso e de duração.
 */
export const TIPOS_VIDEO = ["video/mp4", "video/webm", "video/quicktime"];
export const LIMITES_MIDIA = {
  gifBytes: 2.5 * 1024 * 1024,
  videoBytes: 5 * 1024 * 1024,
  videoSegundosMin: 1,
  videoSegundosMax: 15,
  ladoMinimo: 120,
  /** Teto do arquivo em base64 (o banco repete esta trava). */
  dataUrlMax: 7_000_000,
} as const;

export function midiaValida(tipo: unknown, v: unknown): boolean {
  if (typeof v !== "string" || v.length > LIMITES_MIDIA.dataUrlMax) return false;
  if (tipo === "gif") return /^data:image\/gif;base64,[A-Za-z0-9+/=]+$/.test(v);
  if (tipo === "video") return /^data:video\/(mp4|webm);base64,[A-Za-z0-9+/=]+$/.test(v);
  return false;
}

const mb = (b: number) => (b / 1024 / 1024).toFixed(1).replace(".", ",");

/** Confere um GIF antes de usar: peso e tamanho. */
export function avaliarGif(e: { bytes: number; w: number; h: number }): { erro: string | null; avisos: string[] } {
  if (e.bytes > LIMITES_MIDIA.gifBytes) {
    return { erro: `O GIF tem ${mb(e.bytes)} MB; o máximo é ${mb(LIMITES_MIDIA.gifBytes)} MB. Diminua o tamanho (largura de 480 a 640 px) ou a duração e envie de novo.`, avisos: [] };
  }
  if (Math.min(e.w, e.h) < LIMITES_MIDIA.ladoMinimo) return { erro: `O GIF é pequeno demais (${e.w}×${e.h} px). Use ao menos ${LIMITES_MIDIA.ladoMinimo} px de lado.`, avisos: [] };
  return { erro: null, avisos: avisosDeProporcao(e.w, e.h) };
}

/** Confere um vídeo antes de usar: peso, duração e tamanho. */
export function avaliarVideo(e: { bytes: number; duracao: number; w: number; h: number }): { erro: string | null; avisos: string[] } {
  if (e.bytes > LIMITES_MIDIA.videoBytes) {
    return { erro: `O vídeo tem ${mb(e.bytes)} MB; o máximo é ${mb(LIMITES_MIDIA.videoBytes)} MB. Exporte em 720p (1280×720), sem áudio, com até ${LIMITES_MIDIA.videoSegundosMax} segundos.`, avisos: [] };
  }
  if (!(e.duracao >= LIMITES_MIDIA.videoSegundosMin)) return { erro: "O vídeo é curto demais (menos de 1 segundo).", avisos: [] };
  if (e.duracao > LIMITES_MIDIA.videoSegundosMax + 0.5) {
    return { erro: `O vídeo tem ${Math.round(e.duracao)} segundos; o máximo é ${LIMITES_MIDIA.videoSegundosMax}. Corte o trecho principal e envie de novo.`, avisos: [] };
  }
  if (Math.min(e.w, e.h) < LIMITES_MIDIA.ladoMinimo) return { erro: `O vídeo é pequeno demais (${e.w}×${e.h} px). Use ao menos ${LIMITES_MIDIA.ladoMinimo} px de lado.`, avisos: [] };
  return { erro: null, avisos: avisosDeProporcao(e.w, e.h) };
}

/** A mídia animada aparece em formato de tela (16:9): o que sobrar nas laterais ou no topo é cortado. */
function avisosDeProporcao(w: number, h: number): string[] {
  const p = w / h;
  return p < 1.5 || p > 2.05 ? ["A mídia aparece em formato de tela (16:9): o excesso nas laterais ou no topo e no fundo é cortado. Deixe o assunto no centro. O ideal é 1280×720 px."] : [];
}

/** Só HTTPS: nada de `javascript:`, `data:` ou `http:` no link do botão. */
const urlHttps = z
  .string()
  .trim()
  .max(LIMITES_ANUNCIO.url, "Endereço muito longo")
  .refine((v) => {
    try {
      const u = new URL(v);
      return u.protocol === "https:" && !/\s/.test(v);
    } catch {
      return false;
    }
  }, "Use um endereço que comece com https://");

const opcional = (s: z.ZodType<string, string>) =>
  z
    .string()
    .trim()
    .optional()
    .transform((v) => (v ? v : null))
    .pipe(z.union([z.null(), s]));

export const novoAnuncioSchema = z
  .object({
    titulo: z.string().trim().min(3, "Título muito curto").max(LIMITES_ANUNCIO.titulo, "Título muito longo"),
    formato: z.enum(["padrao", "banner"]).default("padrao"),
    texto: z.string().trim().max(LIMITES_ANUNCIO.texto, `Texto: no máximo ${LIMITES_ANUNCIO.texto} caracteres`).default(""),
    imagem_data: z.string().nullable().optional().transform((v) => v || null).pipe(z.union([z.null(), z.string().refine((v) => imagemValida(v, BANNER.limiteDataUrl), "Imagem inválida ou grande demais")])),
    imagem_celular_data: z.string().nullable().optional().transform((v) => v || null).pipe(z.union([z.null(), z.string().refine((v) => imagemValida(v, BANNER.limiteDataUrl), "Imagem de celular inválida ou grande demais")])),
    midia_tipo: z.enum(["gif", "video"]).nullable().optional().transform((v) => v ?? null),
    midia_data: z.string().nullable().optional().transform((v) => v || null),
    link_url: opcional(urlHttps),
    rotulo_link: opcional(z.string().min(2, "Botão: ao menos 2 letras").max(LIMITES_ANUNCIO.rotuloLink, "Texto do botão muito longo")),
    publico: z.enum(["todos", "alunos", "equipe"]),
    inicio: z.string().nullable().optional(),
    fim: z.string().nullable().optional(),
    ordem: z.number().int().min(0).max(999).default(0),
  })
  .superRefine((v, ctx) => {
    if (v.formato === "padrao" && v.texto.length < 3) ctx.addIssue({ code: "custom", path: ["texto"], message: "Texto muito curto" });
    if (v.formato === "padrao" && v.imagem_data !== null && !imagemValida(v.imagem_data)) ctx.addIssue({ code: "custom", path: ["imagem_data"], message: "Imagem grande demais para este formato" });
    if (v.formato === "banner" && v.imagem_data === null) ctx.addIssue({ code: "custom", path: ["imagem_data"], message: "O banner completo precisa de uma imagem: envie no campo \"Banner\" (a versão de celular é opcional)" });
    if (v.formato === "padrao" && v.imagem_celular_data !== null) ctx.addIssue({ code: "custom", path: ["imagem_celular_data"], message: "A versão de celular só existe no banner completo" });
    if ((v.midia_data === null) !== (v.midia_tipo === null)) ctx.addIssue({ code: "custom", path: ["midia_data"], message: "Mídia incompleta: tente enviar de novo" });
    if (v.midia_data !== null && !midiaValida(v.midia_tipo, v.midia_data)) ctx.addIssue({ code: "custom", path: ["midia_data"], message: "GIF ou vídeo inválido (use GIF, MP4 ou WebM dentro dos limites)" });
    if (v.midia_data !== null && v.imagem_data === null) ctx.addIssue({ code: "custom", path: ["imagem_data"], message: "A mídia precisa de uma imagem de capa" });
    if (v.formato === "padrao" && v.link_url && !v.rotulo_link) ctx.addIssue({ code: "custom", path: ["rotulo_link"], message: "Informe o texto do botão do link" });
    if (v.rotulo_link && !v.link_url) ctx.addIssue({ code: "custom", path: ["link_url"], message: "Informe o endereço do link" });
    if (v.inicio && v.fim && new Date(v.fim) <= new Date(v.inicio)) ctx.addIssue({ code: "custom", path: ["fim"], message: "O fim precisa ser depois do início" });
  });

export type NovoAnuncio = z.infer<typeof novoAnuncioSchema>;

/** Está no ar agora? (a regra do banco faz o mesmo; aqui evita mostrar um anúncio que venceu com a página aberta). */
export function noAr(a: Pick<Anuncio, "ativo" | "inicio" | "fim">, agora: Date): boolean {
  if (!a.ativo) return false;
  if (a.inicio && new Date(a.inicio) > agora) return false;
  if (a.fim && new Date(a.fim) < agora) return false;
  return true;
}

export type SituacaoAnuncio = "no_ar" | "agendado" | "encerrado" | "pausado";

export function situacaoAnuncio(a: Pick<Anuncio, "ativo" | "inicio" | "fim">, agora: Date): SituacaoAnuncio {
  if (!a.ativo) return "pausado";
  if (a.inicio && new Date(a.inicio) > agora) return "agendado";
  if (a.fim && new Date(a.fim) < agora) return "encerrado";
  return "no_ar";
}

/** Próximo anúncio do rodízio (volta ao primeiro). */
export function proximoIndice(atual: number, total: number): number {
  return total <= 0 ? 0 : (atual + 1) % total;
}


/** Medidas recomendadas da imagem (aparece quadrada no rodapé: 48 px no celular, 56 no tablet, 64 no computador). */
export const IMAGEM_RECOMENDADA = 800;
export const LADO_MINIMO_RECUSA = 100;
export const LADO_MINIMO_IDEAL = 400;

/** Confere o tamanho original da imagem escolhida: recusa a minúscula e avisa sobre pequena ou não quadrada. */
export function avaliarDimensoesImagem(w: number, h: number): { erro: string | null; avisos: string[] } {
  if (!(w > 0) || !(h > 0)) return { erro: "Não consegui ler o tamanho dessa imagem.", avisos: [] };
  const menor = Math.min(w, h);
  if (menor < LADO_MINIMO_RECUSA) {
    return { erro: `A imagem é pequena demais (${w}×${h} px). Use uma com pelo menos ${LADO_MINIMO_RECUSA} px de lado; o ideal é ${IMAGEM_RECOMENDADA}×${IMAGEM_RECOMENDADA} px.`, avisos: [] };
  }
  const avisos: string[] = [];
  if (menor < LADO_MINIMO_IDEAL) avisos.push(`Imagem pequena (${w}×${h} px): pode ficar borrada. O ideal é ${IMAGEM_RECOMENDADA}×${IMAGEM_RECOMENDADA} px.`);
  const proporcao = w / h;
  if (proporcao < 0.9 || proporcao > 1.1) avisos.push("A imagem aparece quadrada: as laterais (ou o topo e o fundo) serão cortados. Deixe o assunto no centro.");
  return { erro: null, avisos };
}

/**
 * Telas em que a faixa de anúncios do rodapé não aparece: a de gestão dos anúncios (a prévia já está na tela) e as de pagamento
 * e de troca de senha, onde a pessoa está concentrada numa tarefa e um banner atrapalha (ou leva para fora sem querer).
 */
export function semFaixaDeAnuncios(pathname: string): boolean {
  return ["/anuncios", "/regularizacao", "/trocar-senha"].some((p) => pathname === p || pathname.startsWith(`${p}/`));
}
