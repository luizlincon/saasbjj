// Regras puras do SaaS multi-academia (fase 1). Nada aqui fala com o banco.

/** Id fixo da academia nº 1: a Progressive que já estava em produção (criada pela migration 20261218100000). */
export const ACADEMIA_PADRAO_ID = "00000000-0000-0000-0000-000000000001";

export const STATUS_DE_ACADEMIA = ["trial", "ativa", "inadimplente", "suspensa", "cancelada"] as const;
export type StatusDeAcademia = (typeof STATUS_DE_ACADEMIA)[number];

export interface Academia {
  id: string;
  nome: string;
  slug: string;
  status: StatusDeAcademia;
  trialAte: string | null;
}

const SLUG = /^[a-z0-9]+(-[a-z0-9]+)*$/;

/** Gera o endereço curto a partir do nome ("Gracie Barra Centro" -> "gracie-barra-centro"). */
export function slugDaAcademia(nome: string): string {
  return nome
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 50)
    .replace(/-+$/g, "");
}

export function slugValido(slug: string): boolean {
  return slug.length >= 2 && slug.length <= 50 && SLUG.test(slug);
}

/** Academia que pode usar o sistema normalmente (em trial, só enquanto o prazo não acabou). */
export function academiaPodeOperar(a: Pick<Academia, "status" | "trialAte">, agora: Date = new Date()): boolean {
  if (a.status === "ativa" || a.status === "inadimplente") return true; // inadimplente: avisa, ainda não bloqueia
  if (a.status === "trial") return !a.trialAte || new Date(a.trialAte).getTime() > agora.getTime();
  return false;
}

/** Suspensa/cancelada/trial vencido: o painel fica só para leitura (os dados nunca são apagados). */
export function academiaSomenteLeitura(a: Pick<Academia, "status" | "trialAte">, agora: Date = new Date()): boolean {
  return !academiaPodeOperar(a, agora);
}
