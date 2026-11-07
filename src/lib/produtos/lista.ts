/** Lógica pura de listas das telas em massa (busca, seleção múltipla, contagem de resultados). */

const semAcento = (s: string) =>
  s
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase();

/** Busca por nome ignorando maiúsculas e acentos; todas as palavras digitadas precisam aparecer, em qualquer ordem. */
export function filtrarPorNome<T extends { full_name: string }>(itens: T[], busca: string): T[] {
  const palavras = semAcento(busca).split(/\s+/).filter(Boolean);
  if (palavras.length === 0) return itens;
  return itens.filter((i) => {
    const nome = semAcento(i.full_name);
    return palavras.every((p) => nome.includes(p));
  });
}

/**
 * "Selecionar todos os filtrados": marca/desmarca só os ids filtrados e mantém o resto da seleção.
 * Com `limite`, marcar para quando a seleção chega nele (o excedente é ignorado).
 */
export function alternarTodos(
  selecionados: Set<string>,
  ids: string[],
  marcar: boolean,
  limite = Number.POSITIVE_INFINITY,
): Set<string> {
  const novo = new Set(selecionados);
  for (const id of ids) {
    if (!marcar) novo.delete(id);
    else if (novo.size < limite || novo.has(id)) novo.add(id);
  }
  return novo;
}

export function emLotes<T>(lista: T[], tamanho: number): T[][] {
  const lotes: T[][] = [];
  for (let i = 0; i < lista.length; i += tamanho) lotes.push(lista.slice(i, i + tamanho));
  return lotes;
}

/** Ids por `.in(...)`: acima disso a URL da consulta pode estourar. */
export const LOTE_IDS = 100;

const PAGINA = 1000; // o PostgREST corta respostas em ~1000 linhas, sem erro

/** Lê todas as linhas de uma consulta paginada com `range` (o PostgREST corta em ~1000). */
export async function lerTodasAsPaginas<T>(
  consulta: (de: number, ate: number) => PromiseLike<{ data: T[] | null; error: unknown }>,
): Promise<T[]> {
  const todas: T[] = [];
  for (let de = 0; ; de += PAGINA) {
    const { data, error } = await consulta(de, de + PAGINA - 1);
    if (error) throw error;
    const linhas = data ?? [];
    todas.push(...linhas);
    if (linhas.length < PAGINA) return todas;
  }
}

export function contarPorStatus<T extends { status: string }>(itens: T[]): Record<string, number> {
  const contagem: Record<string, number> = {};
  for (const i of itens) contagem[i.status] = (contagem[i.status] ?? 0) + 1;
  return contagem;
}

/** Faz uma consulta `.in(...)` por lote de ids (de `LOTE_IDS` em `LOTE_IDS`) e junta as linhas. */
export async function lerEmLotes<T>(
  ids: string[],
  consulta: (lote: string[]) => PromiseLike<{ data: T[] | null; error: unknown }>,
): Promise<T[]> {
  const todas: T[] = [];
  for (const lote of emLotes(ids, LOTE_IDS)) {
    const { data, error } = await consulta(lote);
    if (error) throw error;
    todas.push(...(data ?? []));
  }
  return todas;
}
