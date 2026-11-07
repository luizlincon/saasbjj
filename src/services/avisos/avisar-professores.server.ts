import type { SupabaseClient } from "@supabase/supabase-js";
import { montarMensagem } from "@/lib/avisos/mensagem";
import { calcularExpiracao, proximaAbertura } from "@/lib/avisos/tempo";
import { brtParts } from "@/lib/brt";
import { normalizarTelefone } from "@/lib/whatsapp";

/**
 * Avisa o professor da turma (cartão no painel + WhatsApp) quando um aluno com pendência financeira passa na
 * biometria. O texto nunca leva valores: professor não vê dinheiro. No máximo um aviso por aluno por dia
 * (a chave carrega a data de Brasília, e o banco ignora a repetição).
 */

export interface AvisarProfessoresDeps {
  supabase: SupabaseClient;
  studentId: string;
  turmaId: string | null;
  agora?: Date | undefined;
}

interface TurmaComProfessor {
  name: string;
  teacher_id: string | null;
  teachers: { id: string; phone: string | null; user_id: string | null } | null;
}

const TURMA_DESCONHECIDA = "(turma não identificada)";

export async function avisarProfessoresPendencia(
  deps: AvisarProfessoresDeps,
): Promise<{ criados: number }> {
  const { supabase, studentId } = deps;
  const agora = deps.agora ?? new Date();
  const { todayISO } = brtParts(agora);

  const { data: modelo, error: erroModelo } = await supabase
    .from("whatsapp_templates")
    .select("key, body")
    .eq("key", "aviso_professor_atraso")
    .eq("active", true)
    .maybeSingle();
  if (erroModelo) throw erroModelo;
  if (!modelo) {
    console.error(
      '[avisos] modelo "aviso_professor_atraso" ausente ou inativo: professores não avisados',
    );
    return { criados: 0 };
  }

  const { data: aluno } = await supabase
    .from("students")
    .select("full_name")
    .eq("id", studentId)
    .maybeSingle();
  const nomeAluno: string = aluno?.full_name ?? "Um aluno";

  let turma: TurmaComProfessor | null = null;
  if (deps.turmaId) {
    const { data, error } = await supabase
      .from("classes")
      .select("name, teacher_id, teachers(id, phone, user_id)")
      .eq("id", deps.turmaId)
      .maybeSingle();
    if (error) throw error;
    turma = data as unknown as TurmaComProfessor | null;
  }

  const professor = turma?.teachers ?? null;
  const variaveis = { aluno: nomeAluno, turma: turma?.name ?? TURMA_DESCONHECIDA };
  const texto = montarMensagem(modelo.body, variaveis);

  const base = {
    tipo: "aviso_professor_atraso",
    student_id: studentId,
    template_key: "aviso_professor_atraso",
    variaveis,
    texto,
    assunto: null,
    expira_em: calcularExpiracao("aviso_professor_atraso", agora).toISOString(),
  };
  const linhas: Array<Record<string, unknown>> = [];

  // Painel: o professor só o enxerga se tiver usuário; do contrário o cartão vai para a administração.
  const painelParaProfessor = professor?.user_id ? professor : null;
  linhas.push({
    ...base,
    chave: `prof_atraso:${studentId}:${todayISO}:painel:${painelParaProfessor?.id ?? "admin"}`,
    canal: "painel",
    destinatario_tipo: painelParaProfessor ? "professor" : "admin",
    teacher_id: painelParaProfessor?.id ?? null,
    destino: null,
    status: "pendente",
    enviar_apos: agora.toISOString(),
  });

  const telefone = normalizarTelefone(professor?.phone);
  if (professor && telefone) {
    linhas.push({
      ...base,
      chave: `prof_atraso:${studentId}:${todayISO}:whatsapp:${professor.id}`,
      canal: "whatsapp",
      destinatario_tipo: "professor",
      teacher_id: professor.id,
      destino: telefone,
      status: "pendente",
      enviar_apos: proximaAbertura(agora).toISOString(),
    });
  }

  const { data: inseridas, error } = await supabase
    .from("notificacoes")
    .upsert(linhas, { onConflict: "chave", ignoreDuplicates: true })
    .select("id");
  if (error) throw error;
  return { criados: (inseridas ?? []).length };
}
