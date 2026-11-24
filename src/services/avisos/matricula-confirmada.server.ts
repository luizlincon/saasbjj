import type { SupabaseClient } from "@supabase/supabase-js";
import { textoNovaMatricula } from "@/lib/matricula-aviso-dono";
import { origemDaMatricula } from "@/lib/matriculas-do-mes";
import { enfileirarAvisoAoAluno } from "./enfileirar.server";

/** Envia um texto ao dono (WhatsApp). `chave` evita mandar duas vezes o mesmo aviso. */
export type AvisarDono = (texto: string, chave: string) => Promise<void>;

/**
 * Boas-vindas depois do primeiro pagamento da matrícula (WhatsApp + e-mail): confirma a matrícula, diz como
 * entrar no portal e o próximo passo (biometria na recepção). Um aviso por MATRÍCULA: a chave de idempotência é o
 * id da matrícula, e cobranças seguintes (mensalidades) não disparam de novo.
 *
 * O cadastro em massa (alunos que já treinavam antes do sistema) NÃO recebe boas-vindas nem gera aviso ao dono: a primeira
 * mensalidade deles não é uma matrícula nova.
 */

interface PrimeiroPagamento {
  studentId: string;
  enrollmentId: string;
  origem: "site" | "recepcao";
}

/** A cobrança paga é o PRIMEIRO pagamento de uma matrícula nova (não do cadastro em massa)? */
async function primeiroPagamentoDeMatriculaNova(supabase: SupabaseClient, chargeId: string): Promise<PrimeiroPagamento | null> {
  const { data: cobranca, error } = await supabase
    .from("charges")
    .select("student_id, enrollment_id")
    .eq("id", chargeId)
    .maybeSingle();
  if (error) throw error;
  const c = cobranca as { student_id: string | null; enrollment_id: string | null } | null;
  if (!c?.student_id || !c.enrollment_id) return null;

  const { data: todas, error: erroTodas } = await supabase
    .from("charges")
    .select("id, status, origin, notes")
    .eq("enrollment_id", c.enrollment_id);
  if (erroTodas) throw erroTodas;
  const lista = (todas ?? []) as Array<{ id: string; status: string; origin: string | null; notes: string | null }>;
  // A que acabou de ser paga já está como `pago`, então a excluímos.
  if (lista.some((x) => x.status === "pago" && x.id !== chargeId)) return null;
  const origem = origemDaMatricula(lista);
  if (origem === "massa") return null;
  return { studentId: c.student_id, enrollmentId: c.enrollment_id, origem };
}

export async function avisarMatriculaConfirmada(
  supabase: SupabaseClient,
  chargeId: string,
  opcoes: { portal?: string | undefined; agora?: Date | undefined } = {},
): Promise<{ criados: number }> {
  const p = await primeiroPagamentoDeMatriculaNova(supabase, chargeId);
  if (!p) return { criados: 0 };
  return enfileirarBoasVindas(supabase, p.studentId, p.enrollmentId, opcoes);
}

async function enfileirarBoasVindas(
  supabase: SupabaseClient,
  studentId: string,
  enrollmentId: string,
  opcoes: { portal?: string | undefined; agora?: Date | undefined },
) {
  const { data: matricula } = await supabase.from("enrollments").select("plan:plans(name)").eq("id", enrollmentId).maybeSingle();
  const plano = (matricula as { plan?: { name?: string } | null } | null)?.plan?.name ?? "";
  return enfileirarAvisoAoAluno({
    supabase,
    studentId,
    tipo: "matricula_confirmada",
    evento: enrollmentId,
    variaveis: { plano, portal: opcoes.portal || "o portal da academia" },
    agora: opcoes.agora,
  });
}

/** Avisa o dono da academia que entrou uma matrícula nova paga. Só no primeiro pagamento e nunca no cadastro em massa. */
export async function avisarDonoDaMatricula(
  supabase: SupabaseClient,
  chargeId: string,
  avisar: AvisarDono,
  site: string,
): Promise<boolean> {
  const p = await primeiroPagamentoDeMatriculaNova(supabase, chargeId);
  if (!p) return false;
  const [{ data: m }, { data: cobr }] = await Promise.all([
    supabase
      .from("enrollments")
      .select("monthly_amount, plans(name), students(full_name, phone), guardians:payer_guardian_id(full_name, phone)")
      .eq("id", p.enrollmentId)
      .maybeSingle(),
    supabase.from("charges").select("amount").eq("id", chargeId).maybeSingle(),
  ]);
  const mat = m as {
    monthly_amount: number | null;
    plans: { name: string } | null;
    students: { full_name: string; phone: string | null } | null;
    guardians: { full_name: string; phone: string | null } | null;
  } | null;
  const texto = textoNovaMatricula({
    aluno: mat?.students?.full_name ?? "Aluno novo",
    responsavel: mat?.guardians?.full_name ?? null,
    plano: mat?.plans?.name ?? "",
    mensalidade: Number(mat?.monthly_amount ?? 0),
    pago: Number((cobr as { amount?: number } | null)?.amount ?? 0),
    telefone: mat?.students?.phone || mat?.guardians?.phone || null,
    origem: p.origem,
    site,
  });
  await avisar(texto, `matricula:${p.enrollmentId}`);
  return true;
}

/**
 * Reenvia as boas-vindas de um aluno: volta para a fila os avisos que falharam ou expiraram (com novo prazo). Se nunca
 * foram gerados, gera a partir da matrícula paga mais recente. Devolve quantos avisos ficaram na fila.
 */
export async function reenviarBoasVindas(
  supabase: SupabaseClient,
  studentId: string,
  opcoes: { portal?: string | undefined; agora?: Date } = {},
): Promise<{ naFila: number }> {
  const agora = opcoes.agora ?? new Date();
  const { data: voltaram, error } = await supabase
    .from("notificacoes")
    .update({
      status: "pendente",
      tentativas: 0,
      erro: null,
      enviar_apos: agora.toISOString(),
      expira_em: new Date(agora.getTime() + 48 * 3600_000).toISOString(),
    })
    .eq("tipo", "matricula_confirmada")
    .eq("student_id", studentId)
    .in("status", ["falhou", "expirada"])
    .select("id");
  if (error) throw error;
  if ((voltaram ?? []).length > 0) return { naFila: voltaram!.length };

  const { data: existentes } = await supabase.from("notificacoes").select("id").eq("tipo", "matricula_confirmada").eq("student_id", studentId).limit(1);
  if ((existentes ?? []).length > 0) return { naFila: 0 }; // já entregue ou já na fila: nada a reenviar

  const { data: mats } = await supabase
    .from("enrollments")
    .select("id, charges(status)")
    .eq("student_id", studentId)
    .order("created_at", { ascending: false });
  const paga = ((mats ?? []) as Array<{ id: string; charges: Array<{ status: string }> | null }>).find((x) => (x.charges ?? []).some((c) => c.status === "pago"));
  if (!paga) throw new Error("O aluno ainda não tem matrícula paga: as boas-vindas saem depois do pagamento.");
  const r = await enfileirarBoasVindas(supabase, studentId, paga.id, { portal: opcoes.portal, agora });
  return { naFila: r.criados };
}

/**
 * Versão para a ativação pós-pagamento: nunca lança. Falha ao avisar não pode desfazer nem travar a ativação da
 * matrícula (o webhook do Asaas seria reenviado a cada erro). Também avisa o dono, quando o aviso está configurado.
 */
export async function avisarMatriculaConfirmadaSemFalhar(
  supabase: SupabaseClient,
  chargeId: string,
  avisarDono: AvisarDono | null = null,
): Promise<void> {
  const site = process.env["PUBLIC_SITE_URL"] || "https://www.progressivebjj.com.br";
  try {
    await avisarMatriculaConfirmada(supabase, chargeId, { portal: process.env["PUBLIC_SITE_URL"] });
  } catch (erro) {
    console.error("[avisos] falha ao enfileirar a boas-vindas da matrícula:", erro);
  }
  if (!avisarDono) return;
  try {
    await avisarDonoDaMatricula(supabase, chargeId, avisarDono, site);
  } catch (erro) {
    console.error("[avisos] falha ao avisar o dono da matrícula nova:", erro);
  }
}
