import type { SupabaseClient } from "@supabase/supabase-js";
import { brtParts } from "@/lib/brt";
import { maskPhone } from "@/lib/format";
import { normalizarTelefone } from "@/lib/whatsapp";
import { presencasNoMes, type TurmaDoAluno } from "@/lib/aulas-aluno";
import { pagamentosFeitos, type PagamentoFeito } from "@/lib/pagamentos-feitos";
import { alunosDoUsuario } from "./frequencia.server";

/**
 * Área do aluno: "Minhas aulas". O cliente é o de serviço, então o escopo ao usuário é feito à mão por `alunosDoUsuario`
 * (o próprio aluno e os dependentes de que é responsável). Nunca se confia em `studentId` vindo do navegador.
 */

export interface PresencaDoAluno {
  id: string;
  /** `YYYY-MM-DD`. */
  data: string;
  turma: string | null;
}

export interface AulasDoAluno {
  studentId: string;
  nome: string;
  turmas: TurmaDoAluno[];
  presencas: PresencaDoAluno[];
  presencasNoMes: number;
}

const LIMITE_PRESENCAS = 30;

type Linha = Record<string, any>;

export async function minhasAulas(deps: { supabase: SupabaseClient; userId: string; agora?: Date | undefined }): Promise<AulasDoAluno[]> {
  const { supabase, userId } = deps;
  const hoje = brtParts(deps.agora ?? new Date()).todayISO;
  const alunos = await alunosDoUsuario({ supabase, userId });
  if (alunos.length === 0) return [];
  const ids = alunos.map((a) => a.id);

  const [matriculas, presencas] = await Promise.all([
    supabase.from("class_enrollments").select("student_id, class_id").in("student_id", ids).eq("active", true),
    // Por aluno (e não um limite só para todos): um responsável com vários filhos não pode ter um deles "sem histórico".
    Promise.all(
      ids.map(async (id) => {
        const r = await supabase
          .from("attendance")
          .select("id, student_id, class_id, attended_on")
          .eq("student_id", id)
          .order("attended_on", { ascending: false })
          .order("attended_at", { ascending: false })
          .limit(LIMITE_PRESENCAS);
        if (r.error) throw r.error;
        return (r.data ?? []) as Linha[];
      }),
    ),
  ]);
  if (matriculas.error) throw matriculas.error;
  const vinculos = (matriculas.data ?? []) as Linha[];

  const idsDeTurma = [...new Set([...vinculos.map((v) => String(v["class_id"])), ...presencas.flat().map((p) => p["class_id"]).filter(Boolean).map(String)])];
  const turmasPorId = new Map<string, Linha>();
  if (idsDeTurma.length > 0) {
    const { data, error } = await supabase
      .from("classes")
      .select("id, name, weekdays, start_time, end_time, teacher_id, active")
      .in("id", idsDeTurma);
    if (error) throw error;
    for (const t of (data ?? []) as Linha[]) turmasPorId.set(String(t["id"]), t);
  }

  // Nome do professor (a visão `teachers_directory` só tem o que é público). Falha aqui nunca derruba a tela: só some o nome.
  const professores = new Map<string, string>();
  const idsProfessor = [...new Set([...turmasPorId.values()].map((t) => t["teacher_id"]).filter(Boolean).map(String))];
  if (idsProfessor.length > 0) {
    try {
      const { data } = await supabase.from("teachers_directory").select("id, full_name").in("id", idsProfessor);
      for (const p of (data ?? []) as Linha[]) if (p["full_name"]) professores.set(String(p["id"]), String(p["full_name"]));
    } catch {
      /* sem nome de professor */
    }
  }

  return alunos.map((aluno, i) => {
    const turmas: TurmaDoAluno[] = vinculos
      .filter((v) => String(v["student_id"]) === aluno.id)
      .map((v) => turmasPorId.get(String(v["class_id"])))
      .filter((t): t is Linha => !!t && t["active"] === true)
      .map((t) => ({
        id: String(t["id"]),
        name: String(t["name"]),
        weekdays: Array.isArray(t["weekdays"]) ? (t["weekdays"] as number[]) : [],
        start_time: String(t["start_time"] ?? ""),
        end_time: (t["end_time"] as string | null) ?? null,
        professor: t["teacher_id"] ? (professores.get(String(t["teacher_id"])) ?? null) : null,
      }))
      .sort((a, b) => a.start_time.localeCompare(b.start_time) || a.name.localeCompare(b.name, "pt-BR"));

    const lista: PresencaDoAluno[] = (presencas[i] ?? []).map((p) => ({
      id: String(p["id"]),
      data: String(p["attended_on"]),
      turma: p["class_id"] ? ((turmasPorId.get(String(p["class_id"]))?.["name"] as string | undefined) ?? null) : null,
    }));

    return { studentId: aluno.id, nome: aluno.full_name, turmas, presencas: lista, presencasNoMes: presencasNoMes(lista.map((p) => p.data), hoje) };
  });
}

export type PagamentoDoUsuario = PagamentoFeito & { students: { full_name: string } | null };

const LIMITE_PAGAMENTOS = 36;

/**
 * Histórico de pagamentos do aluno logado e dos dependentes de que é responsável. Pelo servidor (e não pelo navegador) para o escopo
 * ser SEMPRE a pessoa: a regra do banco libera tudo à administração, e um admin que também é aluno veria os pagamentos da academia inteira.
 */
export async function pagamentosFeitosDoUsuario(deps: { supabase: SupabaseClient; userId: string }): Promise<PagamentoDoUsuario[]> {
  const alunos = await alunosDoUsuario({ supabase: deps.supabase, userId: deps.userId });
  if (alunos.length === 0) return [];
  const { data, error } = await deps.supabase
    .from("charges")
    .select("id, student_id, amount, paid_amount, paid_at, due_date, description, payment_method, invoice_url, status, students(full_name)")
    .in("student_id", alunos.map((a) => a.id))
    .eq("status", "pago")
    .order("paid_at", { ascending: false, nullsFirst: false })
    .limit(LIMITE_PAGAMENTOS);
  if (error) throw error;
  return pagamentosFeitos((data ?? []) as unknown as PagamentoDoUsuario[]);
}

/**
 * Troca o WhatsApp da própria pessoa: a linha de aluno e/ou a de responsável que pertencem ao login (user_id).
 * O alvo nunca vem do navegador. Telefone inválido é recusado (os avisos e a redefinição de senha vão para ele).
 */
export async function atualizarMeuTelefone(deps: {
  supabase: SupabaseClient;
  userId: string;
  telefone: string;
}): Promise<{ telefone: string }> {
  const { supabase, userId } = deps;
  const normalizado = normalizarTelefone(deps.telefone);
  if (!normalizado) throw new Error("Telefone inválido. Informe DDD e número, por exemplo (11) 91234-5678.");
  const guardado = maskPhone(normalizado.slice(2));

  let alterados = 0;
  for (const tabela of ["students", "guardians"] as const) {
    const { data, error } = await supabase.from(tabela).update({ phone: guardado }).eq("user_id", userId).select("id");
    if (error) throw error;
    alterados += (data ?? []).length;
  }
  if (alterados === 0) throw new Error("Não encontrei um cadastro de aluno ou responsável ligado a este login.");
  // A redefinição de senha olha `profiles.phone` primeiro: se o perfil já tem número, ele acompanha a troca (senão o link iria ao antigo).
  const { error: erroPerfil } = await supabase.from("profiles").update({ phone: guardado }).eq("id", userId).neq("phone", "");
  if (erroPerfil) throw erroPerfil;
  return { telefone: guardado };
}

export interface AvisoDoUsuario {
  id: string;
  tipo: string;
  texto: string;
  /** Momento do envio (ISO). */
  em: string;
}

const AVISOS_DIAS = 60;
const AVISOS_MAXIMO = 30;

/**
 * "Meus avisos": o que a academia já enviou ao próprio login (WhatsApp ou e-mail). Só o que foi endereçado A ELE: o aluno
 * adulto vê os avisos do seu cadastro; o responsável, os que foram para o seu cadastro de responsável. Nunca avisos de
 * professor, nem de outro responsável da mesma criança. A mesma mensagem enviada pelos dois canais aparece uma vez só.
 */
export async function meusAvisos(deps: { supabase: SupabaseClient; userId: string; agora?: Date }): Promise<AvisoDoUsuario[]> {
  const { supabase, userId } = deps;
  const desde = new Date((deps.agora ?? new Date()).getTime() - AVISOS_DIAS * 86_400_000).toISOString();

  const [alunos, responsaveis] = await Promise.all([
    supabase.from("students").select("id").eq("user_id", userId),
    supabase.from("guardians").select("id").eq("user_id", userId),
  ]);
  if (alunos.error) throw alunos.error;
  if (responsaveis.error) throw responsaveis.error;
  const alunoIds = ((alunos.data ?? []) as Array<{ id: string }>).map((a) => a.id);
  const responsavelIds = ((responsaveis.data ?? []) as Array<{ id: string }>).map((g) => g.id);

  const colunas = "id, tipo, texto, chave, canal, status, created_at, enviado_em";
  const buscar = async (tipo: "aluno" | "responsavel", coluna: "student_id" | "guardian_id", ids: string[]) => {
    if (ids.length === 0) return [];
    const { data, error } = await supabase
      .from("notificacoes")
      .select(colunas)
      .eq("destinatario_tipo", tipo)
      .in(coluna, ids)
      .in("canal", ["whatsapp", "email"])
      .in("status", ["enviada", "lida"])
      .gte("created_at", desde)
      .order("created_at", { ascending: false })
      .limit(AVISOS_MAXIMO * 2);
    if (error) throw error;
    return (data ?? []) as Array<{ id: string; tipo: string; texto: string; chave: string; created_at: string; enviado_em: string | null }>;
  };

  const linhas = [...(await buscar("aluno", "student_id", alunoIds)), ...(await buscar("responsavel", "guardian_id", responsavelIds))];
  const vistos = new Set<string>();
  const saida: AvisoDoUsuario[] = [];
  for (const l of linhas.sort((a, b) => b.created_at.localeCompare(a.created_at))) {
    // A chave é `tipo:evento:destinatário:canal`: sem o canal, WhatsApp e e-mail da mesma mensagem viram uma.
    const semCanal = l.chave.includes(":") ? l.chave.slice(0, l.chave.lastIndexOf(":")) : l.chave;
    if (vistos.has(semCanal)) continue;
    vistos.add(semCanal);
    saida.push({ id: l.id, tipo: l.tipo, texto: l.texto, em: l.enviado_em ?? l.created_at });
    if (saida.length >= AVISOS_MAXIMO) break;
  }
  return saida;
}