import type { SupabaseClient } from "@supabase/supabase-js";
import { brtParts } from "@/lib/brt";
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
