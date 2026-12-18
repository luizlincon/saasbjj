import type { SupabaseClient } from "@supabase/supabase-js";
import { brtParts } from "@/lib/brt";
import {
  categoriaPorIdade,
  intervaloDoPeriodo,
  ligaDe,
  nomeNoRanking,
  placarNoPeriodo,
  pontuar,
  proximaLiga,
  segundaDaSemana,
  type CategoriaDoRanking,
  type Periodo,
} from "@/lib/ranking";
import { alunosDoUsuario } from "./frequencia.server";
import { PARAMETROS_PADRAO } from "@/lib/quest-parametros";
import { calculoDoRanking, limparCacheDoRanking } from "./ranking.server";
import { lerParametros } from "./quest-parametros.server";

/**
 * Ranking dentro do FlowFight Quest (Fase 8): Kids e adultos em listas SEPARADAS, nos períodos semana, mês e temporada.
 * O cliente é o de serviço: o escopo é feito aqui. Nada vem do navegador além do aluno e do período: os pontos saem só de `attendance`
 * (um registro por aluno por dia), então não há como inflar pontuação, e a meta individual nunca entra na conta.
 *
 * Privacidade: quem não autorizou nunca aparece (adulto por conta própria; criança só com a autorização do RESPONSÁVEL). A lista só
 * mostra nome abreviado e pontos; o ranking Kids não mostra foto. Os ids dos alunos nunca saem daqui.
 */

/** Tamanho padrão da lista pública (a administração pode mudar em `quest_parametros`). */
export const TAMANHO_DO_RANKING_QUEST = PARAMETROS_PADRAO.rankingTamanho;

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Linha = Record<string, any>;

export interface LigaResumo {
  id: string;
  nome: string;
  peca: string;
}

export interface LinhaDoRankingQuest {
  posicao: number;
  /** "Maria S.": nunca o nome completo. */
  nome: string;
  liga: LigaResumo;
  pontos: number;
  aulas: number;
  /** É o aluno que está olhando (só quando ele participa). */
  eu: boolean;
}

export interface MinhaPosicaoNoQuest {
  participa: boolean;
  /** Posição real, só de quem participa. */
  posicao: number | null;
  /** Para quem NÃO participa: a posição que teria entre os participantes. Só a própria família vê. */
  posicaoSeria: number | null;
  pontos: number;
  aulas: number;
  liga: LigaResumo;
  /** Pontos para passar quem está logo acima; `null` no 1º lugar ou fora do ranking. */
  faltam: number | null;
  proximaLiga: { nome: string; faltam: number } | null;
}

export interface RankingDoQuest {
  categoria: CategoriaDoRanking;
  periodo: Periodo;
  de: string;
  ate: string;
  /** `false` quando a administração desligou o ranking desta categoria (hoje, só o Kids pode ser desligado). */
  ativo: boolean;
  totalDeParticipantes: number;
  itens: LinhaDoRankingQuest[];
  eu: MinhaPosicaoNoQuest;
  /** Só para o RESPONSÁVEL de uma criança: pode ligar/desligar a participação dela no ranking Kids. */
  podeAutorizar: boolean;
  /** Para a criança: o responsável já autorizou. */
  autorizado: boolean | null;
}

const resumoDaLiga = (pontos: number, periodo: Periodo, temporadaMeses: number): LigaResumo => {
  const l = ligaDe(pontos, periodo, temporadaMeses);
  return { id: l.id, nome: l.nome, peca: l.peca };
};

/** A pessoa é RESPONSÁVEL (cadastro de responsável vinculado) deste aluno? O login da própria criança não conta. */
async function ehResponsavelDe(
  supabase: SupabaseClient,
  userId: string,
  studentId: string,
): Promise<boolean> {
  const g = await supabase.from("guardians").select("id").eq("user_id", userId);
  if (g.error) throw g.error;
  const ids = ((g.data ?? []) as Linha[]).map((x) => String(x["id"]));
  if (ids.length === 0) return false;
  const v = await supabase
    .from("guardian_students")
    .select("student_id")
    .in("guardian_id", ids)
    .eq("student_id", studentId);
  if (v.error) throw v.error;
  return ((v.data ?? []) as Linha[]).length > 0;
}

/**
 * O ranking de UMA categoria num período, do ponto de vista de um aluno do usuário (o dele ou de um dependente). A categoria vem da
 * idade do aluno. Quem não é do usuário nem dependente dele nunca é consultado.
 */
export async function rankingDoQuest(deps: {
  supabase: SupabaseClient;
  userId: string;
  studentId: string;
  periodo: Periodo;
  agora?: Date | undefined;
}): Promise<RankingDoQuest> {
  const { supabase, userId, studentId, periodo } = deps;
  const hoje = brtParts(deps.agora ?? new Date()).todayISO;
  // Parâmetros da administração (duração da temporada, tamanho da lista, ranking Kids ligado): na falta deles valem os padrões de sempre.
  const parametros = await lerParametros(supabase, { semCache: !!deps.agora });
  const { de, ate } = intervaloDoPeriodo(periodo, hoje, parametros.temporadaMeses);

  const alunos = await alunosDoUsuario({ supabase, userId });
  const aluno = alunos.find((a) => a.id === studentId);
  if (!aluno) throw new Error("Aluno não encontrado.");
  const categoria = categoriaPorIdade(aluno.birth_date, hoje);

  const propria = await supabase
    .from("students")
    .select("status, ranking_visivel, ranking_responsavel_ok")
    .eq("id", studentId)
    .maybeSingle();
  if (propria.error) throw propria.error;
  const linha = (propria.data ?? {}) as Linha;
  const quis =
    categoria === "kids"
      ? linha["ranking_responsavel_ok"] === true
      : linha["ranking_visivel"] === true;

  const temporadaMeses = parametros.temporadaMeses;
  const podeAutorizar = categoria === "kids" && (await ehResponsavelDe(supabase, userId, studentId));
  const autorizado = categoria === "kids" ? linha["ranking_responsavel_ok"] === true : null;

  // Ranking Kids desligado pela administração: ninguém aparece e a tela mostra um aviso. As autorizações dos responsáveis ficam guardadas.
  if (categoria === "kids" && !parametros.rankingKidsAtivo) {
    return {
      categoria,
      periodo,
      de,
      ate,
      ativo: false,
      totalDeParticipantes: 0,
      itens: [],
      eu: { participa: false, posicao: null, posicaoSeria: null, pontos: 0, aulas: 0, liga: resumoDaLiga(0, periodo, temporadaMeses), faltam: null, proximaLiga: null },
      podeAutorizar,
      autorizado,
    };
  }

  const { classificados } = await calculoDoRanking({
    supabase,
    categoria,
    periodo,
    hoje,
    semCache: !!deps.agora,
    temporadaMeses,
  });
  const meu = classificados.find((c) => c.id === studentId);

  // Quem não participa vê onde ficaria: os pontos vêm da própria presença dele, comparados aos de quem participa.
  let pontos = meu?.pontos ?? 0;
  let aulas = meu?.aulas ?? 0;
  if (!meu) {
    const inicioDaBusca = segundaDaSemana(`${hoje.slice(0, 4)}-01-01`);
    const pres = await supabase
      .from("attendance")
      .select("attended_on")
      .eq("student_id", studentId)
      .gte("attended_on", inicioDaBusca)
      .lte("attended_on", hoje);
    if (pres.error) throw pres.error;
    const placar = placarNoPeriodo(
      pontuar(((pres.data ?? []) as Linha[]).map((p) => String(p["attended_on"]))),
      de,
      ate,
    );
    pontos = placar.pontos;
    aulas = placar.aulas;
  }

  const participa = !!meu && quis;
  const acima = classificados.filter((c) => c.pontos > pontos).map((c) => c.pontos);
  const proxima = proximaLiga(pontos, periodo, temporadaMeses);

  return {
    categoria,
    periodo,
    de,
    ate,
    ativo: true,
    totalDeParticipantes: classificados.length,
    itens: classificados.slice(0, parametros.rankingTamanho).map((c) => ({
      posicao: c.posicao,
      nome: nomeNoRanking(c.nome),
      liga: resumoDaLiga(c.pontos, periodo, temporadaMeses),
      pontos: c.pontos,
      aulas: c.aulas,
      eu: participa && c.id === studentId,
    })),
    eu: {
      participa,
      posicao: participa ? (meu?.posicao ?? null) : null,
      posicaoSeria: participa ? null : 1 + classificados.filter((c) => c.pontos > pontos).length,
      pontos,
      aulas,
      liga: resumoDaLiga(pontos, periodo, temporadaMeses),
      faltam: participa && acima.length > 0 ? Math.min(...acima) - pontos : null,
      proximaLiga: proxima ? { nome: proxima.liga.nome, faltam: proxima.faltam } : null,
    },
    podeAutorizar,
    autorizado,
  };
}

/**
 * O RESPONSÁVEL liga ou desliga a participação de uma criança no ranking Kids. Só vale para menor de 16 anos, só para quem é responsável
 * dele (o login da própria criança não basta) e só com matrícula ativa para ligar. Fica gravado quem mudou e quando.
 */
export async function autorizarRankingKids(deps: {
  supabase: SupabaseClient;
  userId: string;
  studentId: string;
  autorizado: boolean;
  agora?: Date | undefined;
}): Promise<{ autorizado: boolean }> {
  const { supabase, userId, studentId, autorizado } = deps;
  const agora = deps.agora ?? new Date();

  const r = await supabase
    .from("students")
    .select("birth_date, status")
    .eq("id", studentId)
    .maybeSingle();
  if (r.error) throw r.error;
  if (!r.data) throw new Error("Aluno não encontrado.");
  const aluno = r.data as Linha;
  if (categoriaPorIdade(aluno["birth_date"], brtParts(agora).todayISO) !== "kids")
    throw new Error("A autorização do responsável é só para alunos com menos de 16 anos.");
  if (!(await ehResponsavelDe(supabase, userId, studentId)))
    throw new Error("Só o responsável por este aluno pode autorizar o ranking Kids.");
  if (autorizado && aluno["status"] !== "ativo")
    throw new Error("Só alunos com matrícula ativa entram no ranking.");

  const g = await supabase
    .from("students")
    .update({
      ranking_responsavel_ok: autorizado,
      ranking_responsavel_por: userId,
      ranking_responsavel_em: agora.toISOString(),
    })
    .eq("id", studentId);
  if (g.error) throw g.error;
  limparCacheDoRanking();
  return { autorizado };
}
