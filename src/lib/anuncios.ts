import { z } from "zod";

/** Regras puras dos anúncios do rodapé (a tela e os testes usam estas; o banco repete as travas essenciais). */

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

export function imagemValida(v: unknown): v is string {
  return typeof v === "string" && v.length <= LIMITE_IMAGEM && /^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(v);
}

/** Tamanho final mantendo a proporção: o lado maior nunca passa de `max` e nada é ampliado. */
export function dimensoesAlvo(w: number, h: number, max = LADO_MAXIMO_IMAGEM): { w: number; h: number } {
  if (!(w > 0) || !(h > 0)) return { w: 0, h: 0 };
  const f = Math.min(1, max / Math.max(w, h));
  return { w: Math.max(1, Math.round(w * f)), h: Math.max(1, Math.round(h * f)) };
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

const opcional = (s: z.ZodType<string>) =>
  z
    .string()
    .trim()
    .optional()
    .transform((v) => (v ? v : null))
    .pipe(z.union([z.null(), s]));

export const novoAnuncioSchema = z
  .object({
    titulo: z.string().trim().min(3, "Título muito curto").max(LIMITES_ANUNCIO.titulo, "Título muito longo"),
    texto: z.string().trim().min(3, "Texto muito curto").max(LIMITES_ANUNCIO.texto, `Texto: no máximo ${LIMITES_ANUNCIO.texto} caracteres`),
    imagem_data: z.string().nullable().optional().transform((v) => v || null).pipe(z.union([z.null(), z.string().refine(imagemValida, "Imagem inválida ou grande demais")])),
    link_url: opcional(urlHttps),
    rotulo_link: opcional(z.string().min(2, "Botão: ao menos 2 letras").max(LIMITES_ANUNCIO.rotuloLink, "Texto do botão muito longo")),
    publico: z.enum(["todos", "alunos", "equipe"]),
    inicio: z.string().nullable().optional(),
    fim: z.string().nullable().optional(),
    ordem: z.number().int().min(0).max(999).default(0),
  })
  .superRefine((v, ctx) => {
    if (v.link_url && !v.rotulo_link) ctx.addIssue({ code: "custom", path: ["rotulo_link"], message: "Informe o texto do botão do link" });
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

/** Chave para lembrar que a pessoa fechou ESTE conjunto de anúncios (um anúncio novo reabre o rodapé). */
export function assinaturaDoConjunto(ids: string[]): string {
  return [...ids].sort().join("|");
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
