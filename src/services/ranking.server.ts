import { academiaDoContexto } from "@/lib/tenant.server";
import type { SupabaseClient } from "@supabase/supabase-js";
import { brtParts } from "@/lib/brt";
import {
  segundaDaSemana,
  classificar,
  categoriaPorIdade,
  ehAdulto,
  intervaloDoPeriodo,
  nomeNoRanking,
  placarNoPeriodo,
  pontuar,
  TEMPORADA_PADRAO,
  type CategoriaDoRanking,
  type Periodo,
} from "@/lib/ranking";

/**
 * Ranking de presença dos ADULTOS (16+). O cliente é o de serviço (a RLS não deixa um aluno ler a presença dos outros),
 * então o escopo é feito aqui: só entra no ranking quem é adulto, está ativo E autorizou aparecer (`ranking_visivel`).
 * Quem não autorizou nunca é devolvido, nem o nome, nem a foto, nem os pontos.
 */

export const TAMANHO_DO_RANKING = 20;
const PAGINA = 1000;
const LOTE_DE_IDS = 100;

export interface ItemDoRanking {
  /** Id do aluno: usado só para pedir a foto (`/api/public/ranking-foto/<id>`). */
  id: string;
  posicao: number;
  nome: string;
  faixa: string;
  pontos: number;
  aulas: number;
  temFoto: boolean;
  /** É o próprio aluno que está olhando. */
  eu: boolean;
}

export interface MinhaPosicao {
  /** Tem 16 anos ou mais (só adultos têm ranking por enquanto). */
  elegivel: boolean;
  /** Autorizou aparecer no ranking. */
  participa: boolean;
  posicao: number | null;
  pontos: number;
  aulas: number;
  /** Autorizou, mas a matrícula não está ativa (ex.: inadimplente): volta sozinho ao ranking quando regularizar. */
  pausado: boolean;
  /** Pontos que faltam para passar quem está logo acima; `null` no 1º lugar ou fora do ranking. */
  faltam: number | null;
}

export interface RankingAdultos {
  periodo: Periodo;
  de: string;
  ate: string;
  totalDeParticipantes: number;
  itens: ItemDoRanking[];
  eu: MinhaPosicao | null;
}

type LinhaAluno = { id: string; full_name: string; belt: string; birth_date: string };

/** Lê todas as páginas de uma consulta (o servidor limita cada resposta a ~1000 linhas). */
async function lerTudo<T>(pagina: (de: number, ate: number) => PromiseLike<{ data: unknown; error: unknown }>): Promise<T[]> {
  const todas: T[] = [];
  for (let de = 0; ; de += PAGINA) {
    const { data, error } = await pagina(de, de + PAGINA - 1);
    if (error) throw error;
    const linhas = (data ?? []) as T[];
    todas.push(...linhas);
    if (linhas.length < PAGINA) break;
  }
  return todas;
}

/** O cálculo é igual para todos (só o "eu" muda): guarda 90 s por período/dia para não refazer o ano inteiro a cada abertura de tela. */
const CACHE_MS = 90_000;
const cache = new Map<string, { ate: number; valor: Calculo }>();
export interface Calculo {
  classificados: ReturnType<typeof classificar>;
  faixaDe: Map<string, string>;
  comFoto: Set<string>;
}

async function calcular(supabase: SupabaseClient, periodo: Periodo, hoje: string, categoria: CategoriaDoRanking, temporadaMeses: number): Promise<Calculo> {
  const { de, ate } = intervaloDoPeriodo(periodo, hoje, temporadaMeses);
  // Começa na segunda-feira da semana de 1º de janeiro: a semana que cruza o ano precisa das aulas de dezembro para fechar o bônus.
  const inicioDaBusca = segundaDaSemana(`${hoje.slice(0, 4)}-01-01`);
  const participantes = (
    await lerTudo<LinhaAluno>((a, b) =>
      supabase
        .from("students")
        .select("id, full_name, belt, birth_date")
        // Adulto entra por conta própria (`ranking_visivel`); criança só com a autorização do RESPONSÁVEL (`ranking_responsavel_ok`).
        .eq(categoria === "kids" ? "ranking_responsavel_ok" : "ranking_visivel", true)
        .eq("status", "ativo")
        .order("id")
        .range(a, b),
    )
  ).filter((s) => categoriaPorIdade(s.birth_date, hoje) === categoria);

  const ids = participantes.map((s) => s.id);
  const datasPorAluno = new Map<string, string[]>();
  const comFoto = new Set<string>();

  for (let i = 0; i < ids.length; i += LOTE_DE_IDS) {
    const lote = ids.slice(i, i + LOTE_DE_IDS);
    const presencas = await lerTudo<{ student_id: string; attended_on: string }>((a, b) =>
      supabase
        .from("attendance")
        .select("student_id, attended_on")
        .in("student_id", lote)
        .gte("attended_on", inicioDaBusca)
        .lte("attended_on", hoje)
        .order("student_id")
        .order("attended_on")
        .range(a, b),
    );
    for (const p of presencas) datasPorAluno.set(p.student_id, [...(datasPorAluno.get(p.student_id) ?? []), p.attended_on]);

    // Foto só para adultos: o ranking Kids nunca mostra nem aponta foto de criança.
    if (categoria === "adultos") {
      const { data: fotos, error } = await supabase.from("students").select("id").in("id", lote).not("photo_url", "is", null);
      if (error) throw error;
      for (const f of (fotos ?? []) as Array<{ id: string }>) comFoto.add(f.id);
    }
  }

  const classificados = classificar(
    participantes.map((s) => ({
      id: s.id,
      nome: s.full_name,
      ...placarNoPeriodo(pontuar(datasPorAluno.get(s.id) ?? []), de, ate),
    })),
  );
  const faixaDe = new Map(participantes.map((s) => [s.id, s.belt]));
  return { classificados, faixaDe, comFoto };
}

/**
 * O cálculo de uma categoria num período, com cache de 90 s. A chave leva a categoria, o período E o dia (antes era uma constante e
 * trocar de mês para ano dentro de 90 s devolvia o resultado errado). Com `agora` injetado (testes) o cache é ignorado.
 */
export async function calculoDoRanking(deps: { supabase: SupabaseClient; categoria: CategoriaDoRanking; periodo: Periodo; hoje: string; semCache: boolean; temporadaMeses?: number | undefined }): Promise<Calculo> {
  const temporadaMeses = deps.temporadaMeses ?? TEMPORADA_PADRAO;
  const chave = `${academiaDoContexto() ?? ""}:${deps.categoria}:${deps.periodo}:${deps.hoje}:${temporadaMeses}`; // por academia
  const guardado = deps.semCache ? undefined : cache.get(chave);
  if (guardado && guardado.ate >= Date.now()) return guardado.valor;
  const valor = await calcular(deps.supabase, deps.periodo, deps.hoje, deps.categoria, temporadaMeses);
  if (!deps.semCache) cache.set(chave, { ate: Date.now() + CACHE_MS, valor });
  return valor;
}

/** Esquece os cálculos guardados: quem entra ou sai do ranking tem de ver o efeito na hora. */
export function limparCacheDoRanking(): void {
  cache.clear();
}

export async function rankingAdultos(deps: {
  supabase: SupabaseClient;
  userId: string;
  periodo: Periodo;
  agora?: Date;
}): Promise<RankingAdultos> {
  const { supabase, userId, periodo } = deps;
  const hoje = brtParts(deps.agora ?? new Date()).todayISO;
  const { de, ate } = intervaloDoPeriodo(periodo, hoje);

  const { classificados, faixaDe, comFoto } = await calculoDoRanking({ supabase, categoria: "adultos", periodo, hoje, semCache: !!deps.agora });

  const { data: proprio, error: erroProprio } = await supabase
    .from("students")
    .select("id, birth_date, ranking_visivel, status")
    .eq("user_id", userId)
    .maybeSingle();
  if (erroProprio) throw erroProprio;
  const meuId = (proprio as { id: string } | null)?.id ?? null;

  let eu: MinhaPosicao | null = null;
  if (proprio) {
    const linha = proprio as { id: string; birth_date: string; ranking_visivel: boolean; status: string };
    const elegivel = ehAdulto(linha.birth_date, hoje);
    const meu = classificados.find((c) => c.id === linha.id);
    const acima = meu ? classificados.filter((c) => c.pontos > meu.pontos).map((c) => c.pontos) : [];
    eu = {
      elegivel,
      participa: !!meu && linha.ranking_visivel,
      pausado: !meu && linha.ranking_visivel && linha.status !== "ativo",
      posicao: meu?.posicao ?? null,
      pontos: meu?.pontos ?? 0,
      aulas: meu?.aulas ?? 0,
      faltam: meu && acima.length > 0 ? Math.min(...acima) - meu.pontos : null,
    };
  }

  return {
    periodo,
    de,
    ate,
    totalDeParticipantes: classificados.length,
    itens: classificados.slice(0, TAMANHO_DO_RANKING).map((c) => ({
      id: c.id,
      posicao: c.posicao,
      nome: nomeNoRanking(c.nome),
      faixa: faixaDe.get(c.id) ?? "branca",
      pontos: c.pontos,
      aulas: c.aulas,
      temFoto: comFoto.has(c.id),
      eu: c.id === meuId,
    })),
    eu,
  };
}

/** Liga/desliga a participação do PRÓPRIO aluno (alvo decidido pelo login). Só adulto e só o próprio cadastro. */
export async function definirParticipacao(deps: {
  supabase: SupabaseClient;
  userId: string;
  visivel: boolean;
  agora?: Date;
}): Promise<{ visivel: boolean }> {
  const { supabase, userId, visivel } = deps;
  const hoje = brtParts(deps.agora ?? new Date()).todayISO;
  const { data, error } = await supabase.from("students").select("id, birth_date, status").eq("user_id", userId).maybeSingle();
  if (error) throw error;
  const aluno = data as { id: string; birth_date: string; status: string } | null;
  if (!aluno) throw new Error("Não encontrei um cadastro de aluno ligado a este login.");
  if (!ehAdulto(aluno.birth_date, hoje)) throw new Error("O ranking é para alunos a partir de 16 anos.");
  if (visivel && aluno.status !== "ativo") throw new Error("Só alunos com matrícula ativa entram no ranking.");
  const { error: erroGravar } = await supabase.from("students").update({ ranking_visivel: visivel }).eq("id", aluno.id);
  if (erroGravar) throw erroGravar;
  limparCacheDoRanking(); // quem entra/sai tem de ver o efeito na hora, não daqui a 90 s
  return { visivel };
}

/**
 * Bytes da foto de quem está no ranking. Só devolve se o aluno é adulto, ativo e autorizou aparecer: o id sozinho
 * nunca expõe a foto de quem não quis.
 */
export async function fotoDoRanking(
  supabase: SupabaseClient,
  id: string,
  agora: Date = new Date(),
): Promise<{ bytes: Uint8Array; tipo: string } | null> {
  const { data, error } = await supabase
    .from("students")
    .select("photo_url, birth_date, status, ranking_visivel")
    .eq("id", id)
    .maybeSingle();
  if (error || !data) return null;
  const a = data as { photo_url: string | null; birth_date: string; status: string; ranking_visivel: boolean };
  if (!a.ranking_visivel || a.status !== "ativo" || !ehAdulto(a.birth_date, brtParts(agora).todayISO)) return null;
  const m = /^data:(image\/jpeg);base64,([A-Za-z0-9+/=]+)$/.exec(a.photo_url ?? "");
  if (!m) return null;
  return { bytes: new Uint8Array(Buffer.from(m[2]!, "base64")), tipo: m[1]! };
}
