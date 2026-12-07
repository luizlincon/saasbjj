import type { SupabaseClient } from "@supabase/supabase-js";
import { brtParts } from "@/lib/brt";
import {
  nivelDeGas,
  sequenciaDeSemanas,
  tabelaAusente,
  gasDasPresencas,
  type NivelDoJogador,
} from "@/lib/checkmat-quest";
import { calcularEvolucao, type EvolucaoDoAluno } from "@/lib/quest-evolucao";
import { idadeEm } from "@/lib/ranking";
import { graduacaoDoAluno, type GraduacaoDoAluno } from "./graduacao-quest.server";
import { metaDoAluno } from "./quest-evolucao.server";

/**
 * Painel da equipe (Fase 9): o professor (com a permissão "Ver alunos") ou a administração acompanha a evolução de um aluno dentro do Quest.
 * É LEITURA PURA: ao contrário da tela do próprio aluno, aqui nada é criado (não gera desafio, não concede medalha, não libera baú, não credita
 * GÁS). O cliente é o de serviço e quem chama já conferiu a permissão. Nunca devolve valores financeiros.
 */

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Linha = Record<string, any>;

export interface AlunoDaBusca {
  id: string;
  nome: string;
  faixa: string;
  grau: number;
}

export interface AcompanhamentoDoAluno {
  studentId: string;
  nome: string;
  tipo: "kids" | "adulto";
  faixa: string;
  grau: number;
  status: string;
  presencas: number;
  sequenciaSemanas: number;
  gas: number;
  nivel: NivelDoJogador;
  evolucao: EvolucaoDoAluno;
  graduacao: GraduacaoDoAluno | null;
  /** As medalhas mais recentes (até 10) e o total conquistado. */
  medalhas: Array<{ nome: string; em: string; origem: string }>;
  totalDeMedalhas: number;
  baus: {
    abertos: Array<{ data: string; categoria: string; item: string | null }>;
    fechados: number;
  };
}

const LIMITE_DA_BUSCA = 15;
const LIMITE_PRESENCAS = 5000;
const dia = (v: unknown) => String(v).slice(0, 10);

/** Busca por nome para a equipe: tira os caracteres que têm sentido no filtro do PostgREST e exige 2 letras ou mais. */
export async function buscarAlunosDaEquipe(
  supabase: SupabaseClient,
  busca: string,
): Promise<AlunoDaBusca[]> {
  const termo = busca.replace(/[%,()*\\]/g, " ").trim();
  if (termo.length < 2) return [];
  const r = await supabase
    .from("students")
    .select("id, full_name, belt, degree")
    .ilike("full_name", `%${termo}%`)
    .order("full_name")
    .limit(LIMITE_DA_BUSCA);
  if (r.error) throw r.error;
  return ((r.data ?? []) as Linha[]).map((a) => ({
    id: String(a["id"]),
    nome: String(a["full_name"]),
    faixa: String(a["belt"]),
    grau: Number(a["degree"]),
  }));
}

async function contar(
  consulta: PromiseLike<{ count: number | null; error: unknown }>,
): Promise<number> {
  const r = await consulta;
  if (r.error) {
    if (tabelaAusente(r.error)) return 0;
    throw r.error;
  }
  return r.count ?? 0;
}

/** O resumo de UM aluno para a equipe; `null` se ele não existe. Só lê. */
export async function acompanharAluno(deps: {
  supabase: SupabaseClient;
  studentId: string;
  agora?: Date | undefined;
  mesesPorCiclo?: number | undefined;
  gasPorPresenca?: number | undefined;
}): Promise<AcompanhamentoDoAluno | null> {
  const { supabase, studentId } = deps;
  const hoje = brtParts(deps.agora ?? new Date()).todayISO;

  const a = await supabase
    .from("students")
    .select("id, full_name, belt, degree, birth_date, created_at, status")
    .eq("id", studentId)
    .maybeSingle();
  if (a.error) throw a.error;
  if (!a.data) return null;
  const aluno = a.data as Linha;

  const pres = await supabase
    .from("attendance")
    .select("attended_on")
    .eq("student_id", studentId)
    .order("attended_on", { ascending: false })
    .limit(LIMITE_PRESENCAS);
  if (pres.error) throw pres.error;
  const datas = ((pres.data ?? []) as Linha[]).map((p) => String(p["attended_on"]));

  // Saldo de GÁS: o último lançamento do extrato; sem extrato (migration pendente ou aluno antigo), a conta pelas presenças.
  let gas = gasDasPresencas(datas.length, deps.gasPorPresenca);
  const ult = await supabase
    .from("gas_extrato")
    .select("saldo_apos")
    .eq("student_id", studentId)
    .order("seq", { ascending: false })
    .limit(1);
  if (ult.error) {
    if (!tabelaAusente(ult.error)) throw ult.error;
  } else if (((ult.data ?? []) as Linha[]).length > 0) {
    gas = Number(((ult.data ?? []) as Linha[])[0]!["saldo_apos"]);
  }

  const { meta } = await metaDoAluno(supabase, studentId);
  const idade = idadeEm(aluno["birth_date"], hoje);

  const graduacao = await graduacaoDoAluno({
    supabase,
    aluno: {
      id: studentId,
      belt: aluno["belt"],
      degree: Number(aluno["degree"]),
      created_at: String(aluno["created_at"]),
      birth_date: aluno["birth_date"] ?? null,
    },
    hoje,
    mesesPorCiclo: deps.mesesPorCiclo,
  }).catch((e) => {
    console.error("[equipe] falha ao ler a graduação:", e);
    return null;
  });

  const med = await supabase
    .from("quest_conquistas")
    .select("conquistada_em, origem, quest_medalhas(nome)")
    .eq("student_id", studentId)
    .order("conquistada_em", { ascending: false })
    .limit(10);
  let medalhas: AcompanhamentoDoAluno["medalhas"] = [];
  if (med.error) {
    if (!tabelaAusente(med.error)) throw med.error;
  } else {
    medalhas = ((med.data ?? []) as Linha[]).map((m) => ({
      nome: String(m["quest_medalhas"]?.["nome"] ?? "Medalha"),
      em: dia(m["conquistada_em"]),
      origem: String(m["origem"]),
    }));
  }
  const totalDeMedalhas = await contar(
    supabase
      .from("quest_conquistas")
      .select("id", { count: "exact", head: true })
      .eq("student_id", studentId),
  );

  const abertos = await supabase
    .from("quest_baus")
    .select("aberto_em, quest_bau_categorias(nome), quest_itens(nome)")
    .eq("student_id", studentId)
    .not("aberto_em", "is", null)
    .order("aberto_em", { ascending: false })
    .limit(10);
  let bausAbertos: AcompanhamentoDoAluno["baus"]["abertos"] = [];
  if (abertos.error) {
    if (!tabelaAusente(abertos.error)) throw abertos.error;
  } else {
    bausAbertos = ((abertos.data ?? []) as Linha[]).map((b) => ({
      data: dia(b["aberto_em"]),
      categoria: String(b["quest_bau_categorias"]?.["nome"] ?? "Baú"),
      item: b["quest_itens"]?.["nome"] ?? null,
    }));
  }
  const fechados = await contar(
    supabase
      .from("quest_baus")
      .select("id", { count: "exact", head: true })
      .eq("student_id", studentId)
      .is("aberto_em", null),
  );

  return {
    studentId,
    nome: String(aluno["full_name"]),
    tipo: idade !== null && idade >= 16 ? "adulto" : "kids",
    faixa: String(aluno["belt"]),
    grau: Number(aluno["degree"]),
    status: String(aluno["status"]),
    presencas: datas.length,
    sequenciaSemanas: sequenciaDeSemanas(datas, hoje),
    gas,
    nivel: nivelDeGas(gas),
    evolucao: calcularEvolucao(datas, hoje, meta),
    graduacao,
    medalhas,
    totalDeMedalhas,
    baus: { abertos: bausAbertos, fechados },
  };
}
