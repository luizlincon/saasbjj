import type { SupabaseClient } from "@supabase/supabase-js";
import { brtParts } from "@/lib/brt";
import type { Belt } from "@/lib/checkmat";
import { carregarEvolucao } from "@/lib/frequencia/carregar-evolucao";
import type { Evolucao } from "@/lib/frequencia/evolucao";
import { mensagemCheckin, type MensagemCheckin } from "@/lib/frequencia/mensagens";
import type { PontoGeo } from "@/lib/geo";
import { registrarCheckinGeo } from "./checkin-geo.server";

/**
 * Regras das server functions de frequência (`frequencia.functions.ts`), separadas para serem testáveis.
 * Aqui o `supabase` é o cliente de serviço: o escopo ao usuário é feito À MÃO, por `alunosDoUsuario`.
 * Nunca se confia no `studentId` que vem do navegador.
 */

export interface AlunoDoUsuario {
  id: string;
  full_name: string;
  belt: Belt;
  degree: number;
  created_at: string;
  birth_date: string | null;
}

const COLUNAS = "id, full_name, belt, degree, created_at, birth_date";

/** Alunos do próprio usuário (`students.user_id`) mais os de que ele é responsável (`guardians.user_id`). */
export async function alunosDoUsuario(deps: {
  supabase: SupabaseClient;
  userId: string;
}): Promise<AlunoDoUsuario[]> {
  const { supabase, userId } = deps;

  const [proprios, responsavel] = await Promise.all([
    supabase.from("students").select(COLUNAS).eq("user_id", userId),
    supabase.from("guardians").select("id").eq("user_id", userId),
  ]);
  if (proprios.error) throw proprios.error;
  if (responsavel.error) throw responsavel.error;

  const porId = new Map<string, AlunoDoUsuario>();
  for (const a of (proprios.data ?? []) as AlunoDoUsuario[]) porId.set(a.id, a);

  const guardianIds = ((responsavel.data ?? []) as Array<{ id: string }>).map((g) => g.id);
  if (guardianIds.length > 0) {
    const { data: vinculos, error: erroVinculos } = await supabase
      .from("guardian_students")
      .select("student_id")
      .in("guardian_id", guardianIds);
    if (erroVinculos) throw erroVinculos;
    const filhos = [
      ...new Set(((vinculos ?? []) as Array<{ student_id: string }>).map((v) => v.student_id)),
    ];
    if (filhos.length > 0) {
      const { data, error } = await supabase.from("students").select(COLUNAS).in("id", filhos);
      if (error) throw error;
      for (const a of (data ?? []) as AlunoDoUsuario[]) porId.set(a.id, a);
    }
  }

  return [...porId.values()].sort((a, b) => a.full_name.localeCompare(b.full_name, "pt-BR"));
}

export async function checkinDoUsuario(deps: {
  supabase: SupabaseClient;
  userId: string;
  entrada: { studentId: string } & PontoGeo;
  now?: Date | undefined;
}): Promise<MensagemCheckin> {
  const { supabase, userId, entrada } = deps;

  const alunos = await alunosDoUsuario({ supabase, userId });
  if (!alunos.some((a) => a.id === entrada.studentId)) {
    throw new Error("Sem permissão para fazer check-in deste aluno.");
  }

  const resultado = await registrarCheckinGeo({
    supabase,
    studentId: entrada.studentId,
    ponto: {
      latitude: entrada.latitude,
      longitude: entrada.longitude,
      precisaoM: entrada.precisaoM,
    },
    now: deps.now,
  });
  return mensagemCheckin(resultado);
}

export interface EvolucaoDoAluno {
  studentId: string;
  nome: string;
  belt: Belt;
  degree: number;
  evolucao: Evolucao;
  presencasNoAno: number;
}

export async function evolucaoDoUsuario(deps: {
  supabase: SupabaseClient;
  userId: string;
  agora?: Date | undefined;
}): Promise<EvolucaoDoAluno[]> {
  const { supabase } = deps;
  const { todayISO } = brtParts(deps.agora ?? new Date());
  const alunos = await alunosDoUsuario({ supabase, userId: deps.userId });

  return Promise.all(
    alunos.map(async (aluno) => {
      const { evolucao, presencasNoAno } = await carregarEvolucao({
        supabase,
        aluno,
        hojeISO: todayISO,
      });
      return {
        studentId: aluno.id,
        nome: aluno.full_name,
        belt: aluno.belt,
        degree: aluno.degree,
        evolucao,
        presencasNoAno,
      };
    }),
  );
}
