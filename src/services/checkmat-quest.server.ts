import type { SupabaseClient } from "@supabase/supabase-js";
import { brtParts } from "@/lib/brt";
import { gasDasPresencas, tabelaAusente, nivelDeGas, perfilDoQuest, presencasDoMes, sequenciaDeSemanas, type NivelDoJogador, type PerfilQuest } from "@/lib/checkmat-quest";
import { ehAdulto, idadeEm, ligaDe } from "@/lib/ranking";
import { alunosDoUsuario } from "./frequencia.server";
import { rankingAdultos } from "./ranking.server";
import { desafioDoAluno, lerConfig, type DesafioDoAluno } from "./quest-desafios.server";
import { graduacaoDoAluno, type GraduacaoDoAluno } from "./graduacao-quest.server";
import { medalhasDoAluno, type MedalhasDoAluno } from "./quest-medalhas.server";
import { recompensasDoAluno, type RecompensasDoAluno } from "./quest-baus.server";
import { metaDoAluno } from "./quest-evolucao.server";
import { lerParametros } from "./quest-parametros.server";
import type { ParametrosDoQuest } from "@/lib/quest-parametros";
import { calcularEvolucao, type EvolucaoDoAluno } from "@/lib/quest-evolucao";

/**
 * Tela principal do FlowFight Quest (só lê; a única escrita é gerar o desafio Kids do dia, idempotente). O cliente é o de serviço, então o escopo é feito à mão:
 * `alunosDoUsuario` devolve o próprio aluno e os dependentes de que a pessoa é responsável; o navegador nunca escolhe o aluno.
 * Nada aqui grava no banco nem toca em presença, cobrança ou graduação: só lê o que o aplicativo já registrou.
 */

export interface RankingResumo {
  participa: boolean;
  posicao: number | null;
  trofeus: number;
  liga: string | null;
}

export interface LinhaDoExtrato {
  seq: number;
  /** `YYYY-MM-DD`. */
  data: string;
  origem: string;
  descricao: string;
  turma: string | null;
  quantidade: number;
  saldoApos: number;
}

export interface QuestDoAluno {
  studentId: string;
  nome: string;
  /** Experiência do aluno em si (idade): Kids ou Adulto. */
  tipo: "kids" | "adulto";
  faixa: string;
  grau: number;
  gas: number;
  nivel: NivelDoJogador;
  sequenciaSemanas: number;
  presencas: number;
  presencasNoMes: number;
  /** Últimos lançamentos de GÁS; `null` enquanto a migration do extrato não foi aplicada (o saldo vem das presenças). */
  extrato: LinhaDoExtrato[] | null;
  /** Desafio Kids do dia (só crianças; `null` se não há ou se a migration dos desafios ainda não foi aplicada). */
  desafio: DesafioDoAluno | null;
  /** Só adultos (o ranking Kids entra na Fase 8) e só para quem vê a própria conta. */
  ranking: RankingResumo | null;
  /** Ciclo de 4 meses, graus e histórico de graduações (Fase 4); `null` se a leitura falhar (o resto da tela continua). */
  graduacao: GraduacaoDoAluno | null;
  /** Quadro de medalhas (Fase 5); `null` se a migration ainda não foi aplicada ou a leitura falhar (o resto da tela continua). */
  medalhas: MedalhasDoAluno | null;
  /** Baús liberados por marcos de GÁS e coleção de itens (Fase 6); `null` se a migration ainda não foi aplicada ou a leitura falhar. */
  recompensas: RecompensasDoAluno | null;
  /** Minha Evolução (Fase 8): presenças do mês contra a meta, comparação com o mês anterior e histórico. A meta é só acompanhamento. */
  evolucao: EvolucaoDoAluno;
  /** `false` enquanto a migration da meta não foi aplicada (o campo de escolher a meta fica escondido). */
  metaDisponivel: boolean;
}

export interface QuestDoUsuario {
  /** Como a pessoa que está logada é tratada (equipe, responsável, adulto ou kids). */
  perfil: PerfilQuest;
  alunos: QuestDoAluno[];
  /** Parâmetros da administração que aparecem nos textos da tela (GÁS por presença, meses do ciclo, ...). */
  parametros: ParametrosDoQuest;
}

/** Lançamentos mostrados no extrato da tela. */
const LIMITE_EXTRATO = 30;

/** Teto de linhas de presença lidas por aluno (um aluno treina uns 150 dias por ano). */
const LIMITE_PRESENCAS = 5000;

type Linha = Record<string, any>;

/**
 * Extrato e saldo de GÁS. O saldo é o `saldo_apos` do último lançamento. Sem a tabela (migration pendente) ou com o extrato ainda vazio
 * apesar de haver presenças, cai para a conta pelas presenças (10 cada), para nunca mostrar 0 de quem já treinou.
 */
async function lerExtrato(supabase: SupabaseClient, studentId: string, presencas: number, gasPorPresenca: number): Promise<{ extrato: LinhaDoExtrato[] | null; gas: number }> {
  const derivado = gasDasPresencas(presencas, gasPorPresenca);
  const { data, error } = await supabase
    .from("gas_extrato")
    .select("seq, ocorreu_em, origem, descricao, quantidade, saldo_apos, class_id")
    .eq("student_id", studentId)
    .order("seq", { ascending: false })
    .limit(LIMITE_EXTRATO);
  if (error) {
    if (tabelaAusente(error)) return { extrato: null, gas: derivado };
    throw error;
  }
  const linhas = (data ?? []) as Linha[];
  if (linhas.length === 0) return { extrato: [], gas: derivado };

  const idsDeTurma = [...new Set(linhas.map((l) => l["class_id"]).filter(Boolean).map(String))];
  const turmas = new Map<string, string>();
  if (idsDeTurma.length > 0) {
    const { data: classes } = await supabase.from("classes").select("id, name").in("id", idsDeTurma);
    for (const c of (classes ?? []) as Linha[]) turmas.set(String(c["id"]), String(c["name"]));
  }
  return {
    gas: Number(linhas[0]!["saldo_apos"]),
    extrato: linhas.map((l) => ({
      seq: Number(l["seq"]),
      data: String(l["ocorreu_em"]),
      origem: String(l["origem"]),
      descricao: String(l["descricao"]),
      turma: l["class_id"] ? (turmas.get(String(l["class_id"])) ?? null) : null,
      quantidade: Number(l["quantidade"]),
      saldoApos: Number(l["saldo_apos"]),
    })),
  };
}

export async function questDoUsuario(deps: { supabase: SupabaseClient; userId: string; agora?: Date | undefined }): Promise<QuestDoUsuario> {
  const { supabase, userId } = deps;
  const hoje = brtParts(deps.agora ?? new Date()).todayISO;
  // Parâmetros da administração (GÁS por presença, meses do ciclo...): na falta deles valem os padrões de sempre.
  const parametros = await lerParametros(supabase, { semCache: !!deps.agora });

  const [alunos, papeis] = await Promise.all([
    alunosDoUsuario({ supabase, userId }),
    supabase.from("user_roles").select("role").eq("user_id", userId),
  ]);
  if (papeis.error) throw papeis.error;
  const listaDePapeis = ((papeis.data ?? []) as Linha[]).map((r) => String(r["role"]));

  // Quais desses alunos são o cadastro do próprio usuário (os outros são dependentes).
  const { data: proprios, error: erroProprios } = await supabase.from("students").select("id").eq("user_id", userId);
  if (erroProprios) throw erroProprios;
  const idsProprios = new Set(((proprios ?? []) as Linha[]).map((r) => String(r["id"])));

  const configDesafios = await lerConfig(supabase).catch((e) => {
    console.error("[quest] não leu a configuração dos desafios:", e);
    return null;
  });

  const cartoes = await Promise.all(
    alunos.map(async (aluno): Promise<QuestDoAluno> => {
      const { data, error } = await supabase
        .from("attendance")
        .select("attended_on")
        .eq("student_id", aluno.id)
        .order("attended_on", { ascending: false })
        .limit(LIMITE_PRESENCAS);
      if (error) throw error;
      const datas = ((data ?? []) as Linha[]).map((p) => String(p["attended_on"]));
      const idade = idadeEm(aluno.birth_date, hoje);
      const adulto = ehAdulto(aluno.birth_date, hoje);
      const tipo = idade !== null && idade >= 16 ? "adulto" : "kids";

      // As leituras abaixo não dependem umas das outras: rodam EM PARALELO (antes eram oito esperas em fila por aluno). Só os baús dependem do
      // saldo de GÁS, então começam assim que o extrato chega, sem esperar o resto. Cada uma falha sozinha: o resto da tela continua.
      const extratoP = lerExtrato(supabase, aluno.id, datas.length, parametros.gasPorPresenca);
      const rankingP = (async (): Promise<RankingResumo | null> => {
        if (!adulto || !idsProprios.has(aluno.id)) return null;
        // O ranking é do jogo já existente; se falhar, o resto da tela continua (só some este cartão).
        try {
          const r = await rankingAdultos({ supabase, userId, periodo: "mes", ...(deps.agora ? { agora: deps.agora } : {}) });
          if (!r.eu) return null;
          return { participa: r.eu.participa, posicao: r.eu.posicao, trofeus: r.eu.pontos, liga: r.eu.participa ? ligaDe(r.eu.pontos, "mes").nome : null };
        } catch {
          return null;
        }
      })();

      const [{ extrato, gas }, ranking, { meta, disponivel: metaDisponivel }, desafio, graduacao, medalhas, recompensas] = await Promise.all([
        extratoP,
        rankingP,
        metaDoAluno(supabase, aluno.id).catch((e) => {
          console.error("[quest] falha ao ler a meta:", e);
          return { meta: null, disponivel: false };
        }),
        desafioDoAluno({ supabase, studentId: aluno.id, birthDate: aluno.birth_date, hoje, config: configDesafios }).catch((e) => {
          console.error("[quest] falha ao ler o desafio do dia:", e);
          return null;
        }),
        // Só lê; se falhar, só o cartão "Minha graduação" some.
        graduacaoDoAluno({ supabase, aluno, hoje, mesesPorCiclo: parametros.mesesPorCiclo }).catch((e) => {
          console.error("[quest] falha ao ler a graduação:", e);
          return null;
        }),
        // Concede (idempotente) o que o aluno acabou de merecer e devolve o quadro; se falhar, só a seção Conquistas some.
        medalhasDoAluno({ supabase, studentId: aluno.id, tipo, datas }).catch((e) => {
          console.error("[quest] falha ao ler as medalhas:", e);
          return null;
        }),
        // Libera os baús cujo marco de GÁS foi batido (idempotente); os baús NÃO gastam GÁS, então o saldo é o acumulado.
        extratoP
          .then(({ gas: saldo }) => recompensasDoAluno({ supabase, studentId: aluno.id, saldo }))
          .catch((e) => {
            console.error("[quest] falha ao ler os baús:", e);
            return null;
          }),
      ]);

      return {
        studentId: aluno.id,
        nome: aluno.full_name,
        tipo,
        faixa: aluno.belt,
        grau: aluno.degree,
        gas,
        nivel: nivelDeGas(gas),
        sequenciaSemanas: sequenciaDeSemanas(datas, hoje),
        presencas: datas.length,
        presencasNoMes: presencasDoMes(datas, hoje.slice(0, 7)),
        extrato,
        desafio,
        ranking,
        graduacao,
        medalhas,
        recompensas,
        evolucao: calcularEvolucao(datas, hoje, meta),
        metaDisponivel,
      };
    }),
  );

  const primeiroProprio = alunos.find((a) => idsProprios.has(a.id));
  const perfil = perfilDoQuest({
    papeis: listaDePapeis,
    idade: primeiroProprio ? idadeEm(primeiroProprio.birth_date, hoje) : null,
    temAlunoProprio: idsProprios.size > 0,
    temDependentes: alunos.some((a) => !idsProprios.has(a.id)),
  });

  return { perfil, alunos: cartoes, parametros };
}
