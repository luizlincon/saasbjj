import type { SupabaseClient } from "@supabase/supabase-js";
import { brtParts } from "@/lib/brt";
import { usuarioDoAluno } from "@/lib/visao-aluno";
import { carregarEvolucao } from "@/lib/frequencia/carregar-evolucao";
import type { EvolucaoDoAluno } from "./frequencia.server";

/**
 * "Visão do aluno" do Admin master: monta, SÓ PARA LEITURA, o que o aluno vê em "Minha conta". Não cria sessão nem age em nome
 * do aluno: devolve dados. A checagem do papel é feita por quem chama (`exigirAdminMaster`); aqui o cliente é o de serviço.
 */

export async function exigirAdminMaster(supabase: SupabaseClient, userId: string | undefined): Promise<string> {
  if (!userId) throw new Error("Não autenticado.");
  const { data, error } = await supabase.from("user_roles").select("role").eq("user_id", userId).eq("role", "admin_master").limit(1).maybeSingle();
  if (error) throw error;
  if (!data) throw new Error("Acesso negado: somente o Admin master.");
  return userId;
}

/** Admin master E dono da plataforma (`saas_donos`): a Visão do aluno não é de qualquer Admin master (entra na conta de outra pessoa). */
export async function exigirAcessoVisaoDoAluno(supabase: SupabaseClient, userId: string | undefined): Promise<string> {
  const id = await exigirAdminMaster(supabase, userId);
  const { data, error } = await supabase.from("saas_donos").select("user_id").eq("user_id", id).limit(1).maybeSingle();
  if (error || !data) throw new Error("Acesso negado: a Visão do aluno é restrita.");
  return id;
}

export interface VisaoDoAluno {
  alunos: Array<{
    id: string;
    full_name: string;
    status: string;
    belt: string;
    degree: number;
    is_minor: boolean;
    photo_url: string | null;
    enrollments: Array<{ plans: { name: string } | null }>;
  }>;
  cobrancas: Array<{ id: string; student_id: string; amount: number; due_date: string; status: string; description: string | null }>;
  evolucoes: EvolucaoDoAluno[];
}

/** O aluno escolhido (e, se for menor, ele só; a visão é de UM aluno por vez). */
export async function visaoDoAluno(deps: { supabase: SupabaseClient; studentId: string; agora?: Date | undefined }): Promise<VisaoDoAluno> {
  const { supabase, studentId } = deps;
  const { todayISO } = brtParts(deps.agora ?? new Date());

  const { data: aluno, error } = await supabase
    .from("students")
    .select("id, full_name, status, belt, degree, is_minor, photo_url, created_at, birth_date, enrollments(status, plans(name))")
    .eq("id", studentId)
    .maybeSingle();
  if (error) throw error;
  if (!aluno) throw new Error("Aluno não encontrado.");

  // O plano mostrado no cartão é o da matrícula ativa, se houver (assim a visão não mostra o plano de uma matrícula cancelada).
  const matriculas = ((aluno.enrollments ?? []) as unknown as Array<{ status: string; plans: { name: string } | null }>)
    .slice()
    .sort((a, b) => Number(b.status === "ativa") - Number(a.status === "ativa"));

  const { data: cobrancas, error: erroCob } = await supabase
    .from("charges")
    .select("id, student_id, amount, due_date, status, description")
    .eq("student_id", studentId)
    .order("due_date", { ascending: false })
    .limit(60);
  if (erroCob) throw erroCob;

  const { evolucao, presencasNoAno } = await carregarEvolucao({
    supabase,
    aluno: {
      id: aluno.id,
      belt: aluno.belt,
      degree: aluno.degree,
      created_at: aluno.created_at,
      birth_date: aluno.birth_date,
    },
    hojeISO: todayISO,
  });

  return {
    alunos: [
      {
        id: aluno.id,
        full_name: aluno.full_name,
        status: aluno.status,
        belt: aluno.belt,
        degree: aluno.degree,
        is_minor: aluno.is_minor,
        photo_url: aluno.photo_url ?? null,
        enrollments: matriculas.map((m) => ({ plans: m.plans })),
      },
    ],
    cobrancas: (cobrancas ?? []) as VisaoDoAluno["cobrancas"],
    evolucoes: [{ studentId: aluno.id, nome: aluno.full_name, belt: aluno.belt, degree: aluno.degree, evolucao, presencasNoAno }],
  };
}

const PAPEIS_DA_EQUIPE = ["admin", "admin_master", "teacher"];

/**
 * Prepara a entrada do Admin master na conta de um aluno: acha o login certo (o do aluno, ou o do responsável se for menor) e
 * gera um link de acesso de uso único. O navegador troca de sessão com ele (`verifyOtp`). Nada é enviado por e-mail.
 * Fica registrado no log do servidor quem entrou em qual conta (journalctl --user -u portal-flowfight | grep visao-aluno).
 */
export async function entrarComoAluno(deps: {
  supabase: SupabaseClient;
  adminId: string;
  studentId: string;
}): Promise<{ tokenHash: string; nome: string; alvo: string }> {
  const { supabase, adminId, studentId } = deps;

  const { data: aluno, error } = await supabase
    .from("students")
    .select("id, full_name, user_id, is_minor, guardian_students(guardians(user_id))")
    .eq("id", studentId)
    .maybeSingle();
  if (error) throw error;
  if (!aluno) throw new Error("Aluno não encontrado.");

  const alvo = usuarioDoAluno(aluno as never);
  if (!alvo) throw new Error("Este aluno ainda não tem login: a conta é criada quando o pagamento da matrícula é confirmado.");
  if (alvo === adminId) throw new Error("Esse login é o seu próprio.");

  const { data: papeis, error: erroPapeis } = await supabase.from("user_roles").select("role").eq("user_id", alvo);
  if (erroPapeis) throw erroPapeis;
  if (((papeis ?? []) as Array<{ role: string }>).some((p) => PAPEIS_DA_EQUIPE.includes(p.role))) {
    throw new Error("Este login é de alguém da equipe: não dá para entrar nele por aqui.");
  }

  const { data: usuario, error: erroUsuario } = await supabase.auth.admin.getUserById(alvo);
  const email = usuario?.user?.email;
  if (erroUsuario || !email) throw new Error("Não achei o e-mail de login deste aluno.");

  const { data: link, error: erroLink } = await supabase.auth.admin.generateLink({ type: "magiclink", email });
  const tokenHash = (link as { properties?: { hashed_token?: string } } | null)?.properties?.hashed_token;
  if (erroLink || !tokenHash) {
    console.error("[visao-aluno] não consegui gerar o acesso:", erroLink?.message);
    throw new Error("Não consegui gerar o acesso à conta deste aluno.");
  }

  console.warn(`[visao-aluno] admin_master ${adminId} entrou na conta ${alvo} (aluno ${aluno.id})`);
  return { tokenHash, nome: String(aluno.full_name), alvo };
}