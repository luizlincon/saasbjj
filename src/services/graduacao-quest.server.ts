import type { SupabaseClient } from "@supabase/supabase-js";
import { brtParts } from "@/lib/brt";
import { beltLabel, grupoPorIdade, idadeEmAnos, type Belt } from "@/lib/checkmat";
import { proximaFaixa } from "@/lib/frequencia/evolucao";
import { calcularCiclo, type CicloDeGraduacao, type MarcoDoCiclo } from "@/lib/graduacao/ciclo";
import { GRAU_MAXIMO } from "@/lib/graduacao/lote";
import { emLotes } from "@/lib/produtos/lista";
import { graduarEmLote, type ResultadoGraduacao } from "./graduacao-lote.server";

/**
 * Graduação no FlowFight Quest (Fase 4). A graduação REAL continua sendo do professor: aqui só se lê o que o aplicativo já registrou
 * (`graduations`, `enrollments`, `attendance`) e, na confirmação, se grava pelo mesmo caminho da graduação em massa (`graduarEmLote`),
 * que valida, registra quem concedeu e avisa o aluno. O cliente é o de serviço: o escopo ao usuário é feito À MÃO pelo chamador.
 * Nada aqui toca em cobrança nem em presença.
 */

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Linha = Record<string, any>;

export interface PassoDeGraduacao {
  /** `YYYY-MM-DD`. */
  data: string;
  faixa: Belt;
  grau: number;
}

export interface AlunoParaGraduacao {
  id: string;
  belt: Belt;
  degree: number;
  created_at: string;
  birth_date: string | null;
}

export interface GraduacaoDoAluno {
  ciclo: CicloDeGraduacao;
  /** Do mais recente para o mais antigo. */
  historico: PassoDeGraduacao[];
  /** De onde veio o início do ciclo atual. */
  origemDoCiclo: "graduacao" | "matricula" | "cadastro";
}

/** Passos de graduação mostrados na tela. */
const LIMITE_HISTORICO = 30;
/** Tamanho da página do PostgREST (o servidor corta em ~1000 linhas por consulta). */
const PAGINA = 1000;

/** Lê todas as linhas de uma consulta paginada (o PostgREST devolve no máximo ~1000 por vez). */
async function lerPaginado<T>(
  consulta: (de: number, ate: number) => PromiseLike<{ data: T[] | null; error: unknown }>,
): Promise<T[]> {
  const todas: T[] = [];
  for (let de = 0; ; de += PAGINA) {
    const { data, error } = await consulta(de, de + PAGINA - 1);
    if (error) throw error;
    const lote = data ?? [];
    todas.push(...lote);
    if (lote.length < PAGINA) return todas;
  }
}

function inicioDoCiclo(
  historico: PassoDeGraduacao[],
  matricula: string | null,
  cadastro: string,
): { inicioISO: string; origem: GraduacaoDoAluno["origemDoCiclo"] } {
  const ultima = historico[0];
  if (ultima) return { inicioISO: ultima.data, origem: "graduacao" };
  if (matricula) return { inicioISO: matricula, origem: "matricula" };
  return { inicioISO: brtParts(new Date(cadastro)).todayISO, origem: "cadastro" };
}

/** Ciclo e histórico de UM aluno. */
export async function graduacaoDoAluno(deps: {
  supabase: SupabaseClient;
  aluno: AlunoParaGraduacao;
  hoje: string;
  /** Duração do ciclo em meses (parâmetro da administração); sem informar, vale o padrão de 4. */
  mesesPorCiclo?: number | undefined;
}): Promise<GraduacaoDoAluno> {
  const { supabase, aluno, hoje } = deps;

  const [passos, matricula] = await Promise.all([
    supabase
      .from("graduations")
      .select("belt, degree, graduated_on")
      .eq("student_id", aluno.id)
      .order("graduated_on", { ascending: false })
      .limit(LIMITE_HISTORICO),
    supabase
      .from("enrollments")
      .select("start_date")
      .eq("student_id", aluno.id)
      .order("start_date", { ascending: true })
      .limit(1)
      .maybeSingle(),
  ]);
  if (passos.error) throw passos.error;
  if (matricula.error) throw matricula.error;

  const historico: PassoDeGraduacao[] = ((passos.data ?? []) as Linha[]).map((p) => ({
    data: String(p["graduated_on"]),
    faixa: p["belt"] as Belt,
    grau: Number(p["degree"]),
  }));
  const { inicioISO, origem } = inicioDoCiclo(
    historico,
    (matricula.data as Linha | null)?.["start_date"] ?? null,
    aluno.created_at,
  );

  // Só os dias DEPOIS da graduação: o treino do próprio dia da faixa é anterior a ela (mesma regra da barra de evolução).
  let contagem = supabase
    .from("attendance")
    .select("id", { count: "exact", head: true })
    .eq("student_id", aluno.id);
  contagem =
    origem === "graduacao"
      ? contagem.gt("attended_on", inicioISO)
      : contagem.gte("attended_on", inicioISO);
  const presencas = await contagem;
  if (presencas.error) throw presencas.error;

  return {
    historico,
    origemDoCiclo: origem,
    ciclo: calcularCiclo({
      belt: aluno.belt,
      degree: aluno.degree,
      infantil: grupoPorIdade(idadeEmAnos(aluno.birth_date, hoje)) === "infantil",
      inicioISO,
      hojeISO: hoje,
      presencasNoCiclo: presencas.count ?? 0,
      mesesPorCiclo: deps.mesesPorCiclo,
    }),
  };
}

export interface ProntoParaAvaliar {
  studentId: string;
  nome: string;
  faixa: Belt;
  grau: number;
  marco: Exclude<MarcoDoCiclo, "faixa_final">;
  /** O que o professor confirma: o próximo grau da mesma faixa, ou a nova faixa (grau 0). */
  alvo: { faixa: Belt; grau: number };
  rotuloAtual: string;
  rotuloAlvo: string;
  /** Dia em que o ciclo fechou. */
  fimDoCicloISO: string;
  diasDesdeOFim: number;
}

const dias = (iso: string) => {
  const [a, m, d] = iso.split("-").map(Number) as [number, number, number];
  return Date.UTC(a, m - 1, d) / 86_400_000;
};

/** Alunos cujo ciclo de 4 meses já fechou: quem está esperando avaliação do professor. Os mais atrasados primeiro. */
export async function prontosParaAvaliar(deps: {
  supabase: SupabaseClient;
  agora?: Date | undefined;
  /** Duração do ciclo em meses (parâmetro da administração); sem informar, vale o padrão de 4. */
  mesesPorCiclo?: number | undefined;
}): Promise<ProntoParaAvaliar[]> {
  const { supabase } = deps;
  const hoje = brtParts(deps.agora ?? new Date()).todayISO;

  const alunos = await lerPaginado<Linha>((de, ate) =>
    supabase
      .from("students")
      .select("id, full_name, belt, degree, birth_date, created_at")
      .in("status", ["ativo", "inadimplente"])
      .order("id")
      .range(de, ate),
  );
  if (alunos.length === 0) return [];

  const ultimaGraduacao = new Map<string, string>();
  const primeiraMatricula = new Map<string, string>();
  for (const lote of emLotes(
    alunos.map((a) => String(a["id"])),
    100,
  )) {
    const graduacoes = await lerPaginado<Linha>((de, ate) =>
      supabase
        .from("graduations")
        .select("student_id, graduated_on")
        .in("student_id", lote)
        .order("student_id")
        .range(de, ate),
    );
    for (const g of graduacoes) {
      const id = String(g["student_id"]);
      const data = String(g["graduated_on"]);
      if (!ultimaGraduacao.has(id) || data > ultimaGraduacao.get(id)!)
        ultimaGraduacao.set(id, data);
    }
    const matriculas = await lerPaginado<Linha>((de, ate) =>
      supabase
        .from("enrollments")
        .select("student_id, start_date")
        .in("student_id", lote)
        .order("student_id")
        .range(de, ate),
    );
    for (const m of matriculas) {
      const id = String(m["student_id"]);
      const data = String(m["start_date"]);
      if (!primeiraMatricula.has(id) || data < primeiraMatricula.get(id)!)
        primeiraMatricula.set(id, data);
    }
  }

  const prontos: ProntoParaAvaliar[] = [];
  for (const a of alunos) {
    const id = String(a["id"]);
    const belt = a["belt"] as Belt;
    const grau = Number(a["degree"]);
    const inicioISO =
      ultimaGraduacao.get(id) ??
      primeiraMatricula.get(id) ??
      brtParts(new Date(String(a["created_at"]))).todayISO;
    const ciclo = calcularCiclo({
      belt,
      degree: grau,
      infantil: grupoPorIdade(idadeEmAnos(a["birth_date"], hoje)) === "infantil",
      inicioISO,
      hojeISO: hoje,
      presencasNoCiclo: 0,
      mesesPorCiclo: deps.mesesPorCiclo,
    });
    if (!ciclo.prontoParaAvaliar || ciclo.marco === "faixa_final") continue;
    const alvo =
      ciclo.marco === "proximo_grau"
        ? { faixa: belt, grau: ciclo.grauAlvo! }
        : { faixa: ciclo.faixaAlvo!, grau: 0 };
    prontos.push({
      studentId: id,
      nome: String(a["full_name"]),
      faixa: belt,
      grau,
      marco: ciclo.marco,
      alvo,
      rotuloAtual: beltLabel(belt, grau),
      rotuloAlvo: beltLabel(alvo.faixa, alvo.grau),
      fimDoCicloISO: ciclo.fimISO,
      diasDesdeOFim: Math.max(0, dias(hoje) - dias(ciclo.fimISO)),
    });
  }
  return prontos.sort(
    (x, y) => y.diasDesdeOFim - x.diasDesdeOFim || x.nome.localeCompare(y.nome, "pt-BR"),
  );
}

/** O passo seguinte do aluno: o próximo grau, ou (com 4 graus) a próxima faixa no grau 0. `null` na faixa final. */
export function proximoPasso(
  belt: Belt,
  degree: number,
  infantil: boolean,
): { faixa: Belt; grau: number } | null {
  const destino = proximaFaixa(belt, infantil);
  if (!destino) return null;
  return degree < GRAU_MAXIMO ? { faixa: belt, grau: degree + 1 } : { faixa: destino, grau: 0 };
}

export type ResultadoConfirmacao =
  | { ok: true; de: string; para: string }
  | {
      ok: false;
      motivo: "fichaMudou" | "faixaFinal" | "naoEncontrado" | "recusado" | "erro";
      mensagem: string;
    };

/**
 * O professor confirma o próximo passo (grau ou faixa) de UM aluno. Nunca é automático e nunca pula etapa: o servidor recalcula o
 * passo seguinte a partir da ficha atual e só grava se for exatamente o que o professor viu (`esperado`); se a ficha mudou
 * (outro professor confirmou, clique repetido), recusa em vez de gravar duas vezes. A data é o dia de hoje em Brasília e quem
 * concedeu fica em `graduations.awarded_by` (a permissão `graduar` é conferida por quem chama).
 */
export async function confirmarGraduacao(deps: {
  supabase: SupabaseClient;
  studentId: string;
  esperado: { faixa: Belt; grau: number };
  userId: string;
  agora?: Date | undefined;
}): Promise<ResultadoConfirmacao> {
  const { supabase } = deps;
  const agora = deps.agora ?? new Date();
  const hoje = brtParts(agora).todayISO;

  const { data, error } = await supabase
    .from("students")
    .select("id, full_name, belt, degree, birth_date")
    .eq("id", deps.studentId)
    .maybeSingle();
  if (error) throw error;
  if (!data) return { ok: false, motivo: "naoEncontrado", mensagem: "Aluno não encontrado." };
  const aluno = data as Linha;
  const belt = aluno["belt"] as Belt;
  const grau = Number(aluno["degree"]);

  const passo = proximoPasso(
    belt,
    grau,
    grupoPorIdade(idadeEmAnos(aluno["birth_date"], hoje)) === "infantil",
  );
  if (!passo)
    return {
      ok: false,
      motivo: "faixaFinal",
      mensagem: "Este aluno está na faixa final: não há próximo passo para confirmar.",
    };
  if (passo.faixa !== deps.esperado.faixa || passo.grau !== deps.esperado.grau) {
    return {
      ok: false,
      motivo: "fichaMudou",
      mensagem:
        "A ficha do aluno mudou desde que a lista foi carregada. Atualize a lista e confira de novo.",
    };
  }

  const { resultados } = await graduarEmLote({
    supabase,
    linhas: [{ studentId: deps.studentId, belt: passo.faixa, degree: passo.grau }],
    dataISO: hoje,
    awardedBy: deps.userId,
    permitirRetrocesso: false,
    agora,
  });
  const r: ResultadoGraduacao | undefined = resultados[0];
  if (r?.status === "graduado")
    return {
      ok: true,
      de: r.de ?? beltLabel(belt, grau),
      para: r.para ?? beltLabel(passo.faixa, passo.grau),
    };
  if (r?.status === "recusado")
    return {
      ok: false,
      motivo: "recusado",
      mensagem: "A graduação foi recusada pela validação (grau repetido ou inválido).",
    };
  return {
    ok: false,
    motivo: "erro",
    mensagem: r?.erro ?? "Não foi possível registrar a graduação.",
  };
}
