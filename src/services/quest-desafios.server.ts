import type { SupabaseClient } from "@supabase/supabase-js";
import { brtParts } from "@/lib/brt";
import { dentroDaJanela } from "@/lib/avisos/tempo";
import { tabelaAusente } from "@/lib/checkmat-quest";
import {
  BLOQUEIO_MINUTOS_PADRAO,
  desafioAberto,
  ehDiaDeDesafio,
  escolherTarefa,
  estadoDeTentativas,
  GAS_POR_DESAFIO_PADRAO,
  haTokenPossivel,
  MAX_TENTATIVAS_PADRAO,
  tokenConfere,
  type StatusDoDesafio,
  type TarefaDoCatalogo,
} from "@/lib/quest-desafios";
import { idadeEm } from "@/lib/ranking";
import { enfileirarAvisoAoAluno } from "./avisos/enfileirar.server";
import { alunosDoUsuario } from "./frequencia.server";

/**
 * Desafios Kids (Fase 3). O cliente é o de serviço: o escopo ao usuário é feito À MÃO (`alunosDoUsuario`), e o navegador
 * só manda o id do desafio e o que digitou. O TOKEN (4 últimos dígitos do telefone do responsável) é conferido AQUI contra o
 * cadastro; nunca sai do servidor, nem é gravado. A recompensa passa por `aprovar_desafio` (atômica e única por desafio).
 */

type Linha = Record<string, any>;

export interface ConfigDoQuest {
  ativo: boolean;
  diasSemana: number[];
  gasPorDesafio: number;
  maxTentativas: number;
  bloqueioMinutos: number;
}

export interface DesafioDoAluno {
  id: string;
  /** `YYYY-MM-DD`. */
  data: string;
  titulo: string;
  orientacao: string;
  status: "pendente" | "concluido" | "aprovado";
  gas: number;
  /** Algum responsável tem telefone cadastrado (sem ele não existe TOKEN e a recepção precisa cadastrar). */
  tokenPossivel: boolean;
}

/** `null` quando a migration dos desafios ainda não foi aplicada: o recurso simplesmente não aparece. */
export async function lerConfig(supabase: SupabaseClient): Promise<ConfigDoQuest | null> {
  const { data, error } = await supabase
    .from("quest_config")
    .select("ativo, dias_semana, gas_por_desafio, max_tentativas, bloqueio_minutos")
    .maybeSingle();
  if (error) {
    if (tabelaAusente(error)) return null;
    throw error;
  }
  if (!data) return { ativo: true, diasSemana: [2, 5], gasPorDesafio: GAS_POR_DESAFIO_PADRAO, maxTentativas: MAX_TENTATIVAS_PADRAO, bloqueioMinutos: BLOQUEIO_MINUTOS_PADRAO };
  const c = data as Linha;
  return {
    ativo: c["ativo"] === true,
    diasSemana: ((c["dias_semana"] ?? []) as number[]).map(Number),
    gasPorDesafio: Number(c["gas_por_desafio"]),
    maxTentativas: Number(c["max_tentativas"]),
    bloqueioMinutos: Number(c["bloqueio_minutos"]),
  };
}

async function telefonesDosResponsaveis(supabase: SupabaseClient, studentId: string): Promise<Array<string | null>> {
  const { data, error } = await supabase.from("guardian_students").select("guardians(phone)").eq("student_id", studentId);
  if (error) throw error;
  return ((data ?? []) as Linha[]).map((l) => ((l["guardians"] as Linha | null)?.["phone"] as string | null) ?? null);
}

/**
 * Garante o desafio de HOJE da criança (idempotente: `UNIQUE (student_id, data)`). Só se hoje é dia programado, o recurso está ligado,
 * a criança é menor de 16 anos com cadastro `ativo` e existe tarefa adequada à idade.
 */
export async function garantirDesafioDoDia(deps: {
  supabase: SupabaseClient;
  studentId: string;
  hoje: string;
  config: ConfigDoQuest;
}): Promise<{ desafioId: string | null; criado: boolean }> {
  const { supabase, studentId, hoje, config } = deps;
  if (!config.ativo || !ehDiaDeDesafio(config.diasSemana, hoje)) return { desafioId: null, criado: false };

  const { data: existente, error: erroExistente } = await supabase.from("quest_desafios").select("id").eq("student_id", studentId).eq("data", hoje).maybeSingle();
  if (erroExistente) throw erroExistente;
  if (existente) return { desafioId: String((existente as Linha)["id"]), criado: false };

  const { data: aluno, error: erroAluno } = await supabase.from("students").select("id, birth_date, status").eq("id", studentId).maybeSingle();
  if (erroAluno) throw erroAluno;
  const a = aluno as Linha | null;
  const idade = a ? idadeEm(a["birth_date"] as string | null, hoje) : null;
  if (!a || a["status"] !== "ativo" || idade === null || idade >= 16) return { desafioId: null, criado: false };

  const [{ data: tarefas, error: erroTarefas }, { data: recentes, error: erroRecentes }] = await Promise.all([
    supabase.from("quest_tarefas").select("id, titulo, orientacao, idade_min, idade_max, gas, ativa").eq("ativa", true),
    supabase.from("quest_desafios").select("tarefa_id").eq("student_id", studentId).order("data", { ascending: false }).limit(10),
  ]);
  if (erroTarefas) throw erroTarefas;
  if (erroRecentes) throw erroRecentes;
  const tarefa = escolherTarefa((tarefas ?? []) as TarefaDoCatalogo[], {
    studentId,
    dia: hoje,
    idade,
    recentes: new Set(((recentes ?? []) as Linha[]).map((r) => String(r["tarefa_id"]))),
  });
  if (!tarefa) return { desafioId: null, criado: false };

  // `ignoreDuplicates`: se outra chamada criou no mesmo instante, esta não duplica nem falha.
  const { data: inserido, error } = await supabase
    .from("quest_desafios")
    .upsert({ student_id: studentId, tarefa_id: tarefa.id, data: hoje, status: "pendente" }, { onConflict: "student_id,data", ignoreDuplicates: true })
    .select("id");
  if (error) throw error;
  const linha = ((inserido ?? []) as Linha[])[0];
  if (linha) return { desafioId: String(linha["id"]), criado: true };
  const { data: de, error: erroDe } = await supabase.from("quest_desafios").select("id").eq("student_id", studentId).eq("data", hoje).maybeSingle();
  if (erroDe) throw erroDe;
  return { desafioId: de ? String((de as Linha)["id"]) : null, criado: false };
}

/** O desafio que a criança vê na tela: o aberto (pendente ou esperando aprovação) ou o aprovado hoje; `null` se não há. */
export async function desafioDoAluno(deps: { supabase: SupabaseClient; studentId: string; birthDate: string | null; hoje: string; config: ConfigDoQuest | null }): Promise<DesafioDoAluno | null> {
  const { supabase, studentId, hoje, config } = deps;
  if (!config || !config.ativo) return null;
  const idade = idadeEm(deps.birthDate, hoje);
  if (idade === null || idade >= 16) return null;

  // Garante o de hoje (rede de segurança: o normal é o timer das 8h já ter gerado).
  await garantirDesafioDoDia({ supabase, studentId, hoje, config }).catch((e) => console.error("[quest] falha ao garantir o desafio do dia:", e));

  const { data, error } = await supabase
    .from("quest_desafios")
    .select("id, data, status, gas, quest_tarefas(titulo, orientacao, gas)")
    .eq("student_id", studentId)
    .order("data", { ascending: false })
    .limit(10);
  if (error) throw error;
  const linhas = (data ?? []) as Linha[];
  const escolhida =
    linhas.find((l) => desafioAberto(l["status"] as StatusDoDesafio, String(l["data"]), hoje)) ??
    linhas.find((l) => l["status"] === "aprovado" && l["data"] === hoje);
  if (!escolhida) return null;

  const tarefa = (escolhida["quest_tarefas"] ?? {}) as Linha;
  const tokenPossivel = haTokenPossivel(await telefonesDosResponsaveis(supabase, studentId));
  return {
    id: String(escolhida["id"]),
    data: String(escolhida["data"]),
    titulo: String(tarefa["titulo"] ?? "Desafio"),
    orientacao: String(tarefa["orientacao"] ?? ""),
    status: escolhida["status"] as DesafioDoAluno["status"],
    gas: escolhida["status"] === "aprovado" ? Number(escolhida["gas"]) : (tarefa["gas"] as number | null) ?? config.gasPorDesafio,
    tokenPossivel,
  };
}

async function desafioDoUsuario(supabase: SupabaseClient, userId: string, desafioId: string): Promise<Linha> {
  const { data, error } = await supabase.from("quest_desafios").select("id, student_id, data, status, tarefa_id").eq("id", desafioId).maybeSingle();
  if (error) throw error;
  const d = data as Linha | null;
  const alunos = d ? await alunosDoUsuario({ supabase, userId }) : [];
  // Mesma mensagem para "não existe" e "não é seu": não revela desafio de outra família.
  if (!d || !alunos.some((a) => a.id === d["student_id"])) throw new Error("Desafio não encontrado.");
  return d;
}

/** A criança marca "fiz!". Idempotente: repetir não muda nada. */
export async function concluirDesafio(deps: { supabase: SupabaseClient; userId: string; desafioId: string; agora?: Date | undefined }): Promise<{ status: StatusDoDesafio }> {
  const { supabase } = deps;
  const hoje = brtParts(deps.agora ?? new Date()).todayISO;
  const d = await desafioDoUsuario(supabase, deps.userId, deps.desafioId);
  const status = d["status"] as StatusDoDesafio;
  if (status !== "pendente") return { status };
  if (!desafioAberto(status, String(d["data"]), hoje)) return { status: "expirado" };
  const { error } = await supabase
    .from("quest_desafios")
    .update({ status: "concluido", concluido_em: (deps.agora ?? new Date()).toISOString() })
    .eq("id", deps.desafioId)
    .eq("status", "pendente");
  if (error) throw error;
  return { status: "concluido" };
}

export type ResultadoDaAprovacao =
  | { ok: true; gas: number }
  | { ok: false; motivo: "token_invalido"; restantes: number }
  | { ok: false; motivo: "bloqueado" | "sem_telefone" | "nao_concluido" | "ja_aprovado" | "expirado" };

/**
 * O responsável aprova com o TOKEN. Erros são contados (5 em 15 min bloqueiam); a recompensa sai uma única vez e na mesma
 * transação da mudança de status (`aprovar_desafio`). Cada tentativa fica registrada em `quest_aprovacoes`.
 */
export async function aprovarDesafio(deps: { supabase: SupabaseClient; userId: string; desafioId: string; token: string; agora?: Date | undefined }): Promise<ResultadoDaAprovacao> {
  const { supabase } = deps;
  const agora = deps.agora ?? new Date();
  const hoje = brtParts(agora).todayISO;
  const d = await desafioDoUsuario(supabase, deps.userId, deps.desafioId);
  const studentId = String(d["student_id"]);
  const status = d["status"] as StatusDoDesafio;

  if (status === "aprovado") return { ok: false, motivo: "ja_aprovado" };
  if (status === "pendente") return { ok: false, motivo: "nao_concluido" };
  if (status !== "concluido" || !desafioAberto(status, String(d["data"]), hoje)) return { ok: false, motivo: "expirado" };

  const config = (await lerConfig(supabase)) ?? { ativo: true, diasSemana: [], gasPorDesafio: GAS_POR_DESAFIO_PADRAO, maxTentativas: MAX_TENTATIVAS_PADRAO, bloqueioMinutos: BLOQUEIO_MINUTOS_PADRAO };
  // A tentativa é registrada ANTES de conferir o TOKEN e só depois contada: assim uma rajada de chamadas simultâneas não passa toda
  // pelo "ainda tem tentativas" (cada uma enxerga as outras já gravadas). Começa como erro e vira o resultado verdadeiro adiante.
  const ins = await supabase.from("quest_aprovacoes").insert({ desafio_id: deps.desafioId, student_id: studentId, resultado: "token_errado" }).select("id").maybeSingle();
  if (ins.error) throw ins.error;
  const tentativaId = (ins.data as Linha | null)?.["id"] as string | undefined;
  const marcar = async (resultado: "aprovado" | "bloqueado" | "sem_telefone") => {
    if (!tentativaId) return;
    const { error } = await supabase.from("quest_aprovacoes").update({ resultado }).eq("id", tentativaId);
    if (error) console.error("[quest] não atualizou a tentativa de aprovação:", error);
  };

  const desde = new Date(agora.getTime() - config.bloqueioMinutos * 60_000).toISOString();
  const { data: erros, error: erroErros } = await supabase
    .from("quest_aprovacoes")
    .select("id")
    .eq("student_id", studentId)
    .eq("resultado", "token_errado")
    .gte("created_at", desde)
    .limit(config.maxTentativas + 1);
  if (erroErros) throw erroErros;
  // Inclui esta própria tentativa: passou do limite = bloqueado.
  const errosComEsta = ((erros ?? []) as Linha[]).length;
  if (errosComEsta > config.maxTentativas) {
    await marcar("bloqueado");
    return { ok: false, motivo: "bloqueado" };
  }

  const telefones = await telefonesDosResponsaveis(supabase, studentId);
  if (!haTokenPossivel(telefones)) {
    await marcar("sem_telefone");
    return { ok: false, motivo: "sem_telefone" };
  }
  if (!tokenConfere(deps.token, telefones)) {
    return { ok: false, motivo: "token_invalido", restantes: estadoDeTentativas(errosComEsta, config.maxTentativas).restantes };
  }
  await marcar("aprovado");

  const { data: tarefa, error: erroTarefa } = await supabase.from("quest_tarefas").select("gas").eq("id", d["tarefa_id"] as string).maybeSingle();
  if (erroTarefa) throw erroTarefa;
  const gas = ((tarefa as Linha | null)?.["gas"] as number | null) ?? config.gasPorDesafio;

  const { data: venceu, error: erroRpc } = await supabase.rpc("aprovar_desafio", { _desafio: deps.desafioId, _gas: gas });
  if (erroRpc) throw erroRpc;
  // false = outra chamada aprovou no mesmo instante: não credita de novo.
  if (venceu !== true) return { ok: false, motivo: "ja_aprovado" };
  return { ok: true, gas };
}

/**
 * Fase do timer de avisos: nos dias programados, entre 08:00 e 20:00 (Brasília), gera o desafio de cada criança ativa e avisa os
 * responsáveis ("A Progressive tem um novo desafio!"). Idempotente: o desafio é único por criança e dia e o aviso, único por desafio.
 * A falha de uma criança nunca para as outras.
 */
export async function gerarDesafiosEAvisar(deps: { supabase: SupabaseClient; agora?: Date | undefined }): Promise<{ gerados: number; avisados: number }> {
  const { supabase } = deps;
  const agora = deps.agora ?? new Date();
  if (!dentroDaJanela(agora)) return { gerados: 0, avisados: 0 };
  const config = await lerConfig(supabase);
  const hoje = brtParts(agora).todayISO;
  if (!config || !config.ativo || !ehDiaDeDesafio(config.diasSemana, hoje)) return { gerados: 0, avisados: 0 };

  const { data, error } = await supabase.from("students").select("id, birth_date").eq("status", "ativo").order("id").limit(5000);
  if (error) throw error;
  const criancas = ((data ?? []) as Linha[]).filter((s) => {
    const idade = idadeEm(s["birth_date"] as string | null, hoje);
    return idade !== null && idade < 16;
  });

  let gerados = 0;
  let avisados = 0;
  for (const c of criancas) {
    try {
      const { desafioId, criado } = await garantirDesafioDoDia({ supabase, studentId: String(c["id"]), hoje, config });
      if (!desafioId) continue;
      if (criado) gerados += 1;
      const { data: dt } = await supabase.from("quest_desafios").select("status, quest_tarefas(titulo)").eq("id", desafioId).maybeSingle();
      const linha = dt as Linha | null;
      if (!linha || linha["status"] !== "pendente") continue;
      const { criados } = await enfileirarAvisoAoAluno({
        supabase,
        studentId: String(c["id"]),
        tipo: "quest_desafio",
        evento: desafioId,
        variaveis: { tarefa: String(((linha["quest_tarefas"] ?? {}) as Linha)["titulo"] ?? "novo desafio") },
        agora,
      });
      avisados += criados;
    } catch (erro) {
      console.error("[quest] falha ao gerar/avisar o desafio de uma criança:", erro);
    }
  }
  await expirarDesafiosAntigos(supabase, hoje).catch((e) => console.error("[quest] falha ao expirar desafios antigos:", e));
  return { gerados, avisados };
}

/** Marca como expirados os desafios abertos que passaram da validade (limpeza; a tela já os ignora). */
export async function expirarDesafiosAntigos(supabase: SupabaseClient, hoje: string): Promise<void> {
  const limite = new Date(Date.parse(`${hoje}T00:00:00Z`) - 3 * 86_400_000).toISOString().slice(0, 10);
  const { error } = await supabase.from("quest_desafios").update({ status: "expirado" }).in("status", ["pendente", "concluido"]).lte("data", limite);
  if (error && !tabelaAusente(error)) throw error;
}
