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
  imagem_url: string | null;
  link_url: string | null;
  rotulo_link: string | null;
  publico: PublicoAnuncio;
  inicio: string | null;
  fim: string | null;
  ativo: boolean;
  ordem: number;
}

export const LIMITES_ANUNCIO = { titulo: 80, texto: 240, rotuloLink: 30, url: 500 } as const;

/** Só HTTPS: nada de `javascript:`, `data:` ou `http:` em link ou imagem. */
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
    imagem_url: opcional(urlHttps),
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
