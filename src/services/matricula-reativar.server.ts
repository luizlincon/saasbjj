import type { SupabaseClient } from "@supabase/supabase-js";
import { proximoVencimentoApos } from "@/lib/mensalidades";
import { COLUNAS_MATRICULA, criarCobrancaDaMatricula, type AsaasMensalidades } from "@/services/mensalidades/gerar.server";

/**
 * Reativar matrícula cancelada (administração), com um clique: a matrícula volta a `ativa`, o aluno volta a `ativo` (ou
 * `inadimplente`, se ainda tiver dívida) e a próxima mensalidade é criada no próximo vencimento do dia contratado; o gerador
 * continua dali. As mensalidades que o cancelamento apagou NÃO são restauradas (o aluno não paga o período parado), e o PIX
 * Automático e o cartão desligados no cancelamento não voltam sozinhos: a cobrança sai como PIX/fatura e o aluno religa na ficha.
 * Primeiro a cobrança (se o Asaas falhar nada muda); depois a matrícula.
 */

export interface DepsReativar {
  supabase: SupabaseClient;
  asaas: AsaasMensalidades;
  /** Hoje em Brasília, `YYYY-MM-DD`. */
  hoje: string;
  /** Reavalia a situação financeira do aluno (com dívida volta como inadimplente, não como ativo). */
  saude: (studentId: string) => Promise<{ is_regular: boolean }>;
  /** Gera as parcelas do ciclo da matrícula já reativada (o gerador normal, só desta matrícula). */
  gerarParcelas?: ((enrollmentId: string) => Promise<unknown>) | undefined;
  /** Confere vaga do plano antes de reativar (excluindo o próprio aluno se já ocupa). Padrão: conferir de verdade. */
  conferirVaga?: ((studentId: string) => Promise<void>) | undefined;
  /** `false` = academia sem Asaas: reativa sem criar cobrança (o gerador também não roda para ela). */
  cobrar?: boolean | undefined;
}

type Linha = Record<string, any>;

export async function reativarMatricula(
  e: { enrollmentId: string; usuarioId: string },
  deps: DepsReativar,
): Promise<{ proximoVencimento: string | null; statusAluno: "ativo" | "inadimplente" }> {
  const { supabase, hoje } = deps;
  const { data: m, error } = await supabase.from("enrollments").select(`status, ${COLUNAS_MATRICULA}`).eq("id", e.enrollmentId).maybeSingle();
  if (error || !m) throw new Error("Matrícula não encontrada.");
  const mat = m as unknown as Linha;
  if (mat["status"] !== "cancelada" && mat["status"] !== "encerrada") throw new Error("Só dá para reativar uma matrícula cancelada.");

  // Duas matrículas abertas para a mesma pessoa duplicariam a cobrança.
  const { data: outras } = await supabase
    .from("enrollments")
    .select("id")
    .eq("student_id", mat["student_id"])
    .neq("id", e.enrollmentId)
    .in("status", ["ativa", "pendente", "suspensa"])
    .limit(1);
  if (outras && outras.length > 0) throw new Error("O aluno já tem outra matrícula em andamento. Reative só se ela for cancelada.");

  // Reativar ocupa vaga: conferir ANTES de criar cobrança no Asaas (sem vaga, nada muda).
  const conferirVaga = deps.conferirVaga ?? (async (studentId: string) => {
    await (await import("@/services/saas-assinatura.server")).exigirVagaDeAluno(undefined, undefined, { excluirStudentId: studentId });
  });
  await conferirVaga(String(mat["student_id"]));

  // PIX Automático e cartão foram desligados no cancelamento: a cobrança sai como PIX/fatura (nunca presa a algo que não existe mais).
  const matricula: Linha = { ...mat, pix_automatic_authorization_id: null, pix_automatic_status: null, cartao_id: null, cartoes_salvos: null };

  const vencimento = proximoVencimentoApos(hoje, Number(mat["due_day"]));
  let proximoVencimento: string | null = null;
  const { data: existente } = await supabase
    .from("charges")
    .select("id")
    .eq("enrollment_id", e.enrollmentId)
    .eq("due_date", vencimento)
    .is("product_id", null)
    .neq("status", "cancelado")
    .limit(1);
  if (deps.cobrar !== false && (!existente || existente.length === 0)) {
    await criarCobrancaDaMatricula(deps, matricula, vencimento);
    proximoVencimento = vencimento;
  }

  // As mensalidades que o cancelamento apagou saem da linha do tempo da cobrança (mesma marca da trava). Sem isso o gerador
  // continuaria DEPOIS da última cobrança cancelada (ex.: 12 meses à frente) e os meses entre a reativação e ela nunca seriam cobrados;
  // também contariam como parcelas do ciclo e antecipariam a renovação semestral/anual para o preço mensal.
  const { error: eMarca } = await supabase
    .from("charges")
    .update({ cancelada_por_trava: true })
    .eq("enrollment_id", e.enrollmentId)
    .is("product_id", null)
    .eq("status", "cancelado");
  if (eMarca) throw eMarca;

  // Data final já vencida (ciclo semestral/anual que acabou durante a pausa): o gerador pararia na cobrança seguinte (`proximo > end_date`).
  // Reativada, a matrícula segue sem data final.
  const fimVencido = mat["end_date"] && String(mat["end_date"]) < vencimento;
  const { error: eUp } = await supabase
    .from("enrollments")
    .update({ status: "ativa", ...(fimVencido ? { end_date: null } : {}) })
    .eq("id", e.enrollmentId);
  if (eUp) throw eUp;

  // Semestral/anual: o ciclo todo aparece de uma vez (parcelas mensais criadas com antecedência). Gera já, sem esperar o timer de 15 min.
  // Nunca desfaz a reativação: se falhar, o timer repete o mesmo passo.
  if (deps.gerarParcelas) {
    try {
      await deps.gerarParcelas(e.enrollmentId);
    } catch (erro) {
      console.error("[reativar] parcelas do ciclo não geradas agora (o timer repete):", erro);
    }
  }

  const saude = await deps.saude(String(mat["student_id"]));
  const statusAluno = saude.is_regular ? "ativo" : "inadimplente";
  await supabase.from("students").update({ status: statusAluno }).eq("id", mat["student_id"]);
  return { proximoVencimento, statusAluno };
}
