import type { SupabaseClient } from "@supabase/supabase-js";
import { recadosParaExibir, type EscopoRecado, type Recado } from "@/lib/recados/regras";
import type { NovoRecado } from "@/lib/recados/validar";

/**
 * Recados temporários em modal. Quem LÊ (`listarRecadosPendentes`, `marcarRecadoLido`) usa o cliente admin: a RLS não
 * expõe recado a ninguém além da administração, então a regra de "quem pode ver" é do código (`recadosParaExibir`) e
 * nada de recado alheio chega a quem não é alvo. Quem ESCREVE (`criarRecadoAdmin`, `desativarRecadoAdmin`) recebe o
 * cliente do próprio usuário: a RLS (`is_admin()`) é a segunda trava depois da checagem da server function.
 */

const PAGINA = 1000; // limite de linhas por resposta do PostgREST
const LOTE_IDS = 100; // ids por `.in(...)`, para a URL não estourar

export interface RecadoPendente {
  id: string;
  titulo: string;
  mensagem: string;
  umaVez: boolean;
}

interface LinhaRecado {
  id: string;
  titulo: string;
  mensagem: string;
  escopo: EscopoRecado;
  inicio: string;
  fim: string;
  uma_vez: boolean;
  ativo: boolean;
}

function emLotes<T>(lista: T[], tamanho: number): T[][] {
  const lotes: T[][] = [];
  for (let i = 0; i < lista.length; i += tamanho) lotes.push(lista.slice(i, i + tamanho));
  return lotes;
}

type Pagina<T> = PromiseLike<{ data: T[] | null; error: unknown }>;

/** Lê todas as linhas de uma consulta, página a página (o PostgREST corta em ~1000). */
async function lerTodas<T>(consulta: (de: number, ate: number) => Pagina<T>): Promise<T[]> {
  const todas: T[] = [];
  for (let de = 0; ; de += PAGINA) {
    const { data, error } = await consulta(de, de + PAGINA - 1);
    if (error) throw error;
    const linhas = data ?? [];
    todas.push(...linhas);
    if (linhas.length < PAGINA) return todas;
  }
}

/** Alunos ligados ao usuário: ele mesmo como aluno e os filhos de quem é responsável. */
async function alunosDoUsuario(supabase: SupabaseClient, userId: string): Promise<Set<string>> {
  const ids = new Set<string>();

  const { data: proprios, error: erroAluno } = await supabase
    .from("students")
    .select("id")
    .eq("user_id", userId);
  if (erroAluno) throw erroAluno;
  for (const s of (proprios ?? []) as Array<{ id: string }>) ids.add(s.id);

  const { data: responsaveis, error: erroResp } = await supabase
    .from("guardians")
    .select("id")
    .eq("user_id", userId);
  if (erroResp) throw erroResp;
  const guardianIds = ((responsaveis ?? []) as Array<{ id: string }>).map((g) => g.id);
  if (guardianIds.length > 0) {
    const { data: filhos, error: erroFilhos } = await supabase
      .from("guardian_students")
      .select("student_id")
      .in("guardian_id", guardianIds);
    if (erroFilhos) throw erroFilhos;
    for (const f of (filhos ?? []) as Array<{ student_id: string }>) ids.add(f.student_id);
  }
  return ids;
}

export interface ListarDeps {
  /** Cliente admin (service role). */
  supabase: SupabaseClient;
  userId: string;
  agora?: Date | undefined;
}

/** Recados vigentes que se aplicam ao usuário e que ele ainda deve ver. Do mais recente ao mais antigo. */
export async function listarRecadosPendentes(deps: ListarDeps): Promise<RecadoPendente[]> {
  const { supabase, userId } = deps;
  const agora = deps.agora ?? new Date();
  const agoraIso = agora.toISOString();

  const linhas = await lerTodas<LinhaRecado>((de, ate) =>
    supabase
      .from("recados")
      .select("id, titulo, mensagem, escopo, inicio, fim, uma_vez, ativo")
      .eq("ativo", true)
      .lte("inicio", agoraIso)
      .gt("fim", agoraIso)
      .order("inicio", { ascending: false })
      .order("id")
      .range(de, ate),
  );
  if (linhas.length === 0) return [];

  const recados: Recado[] = linhas.map((l) => ({
    id: l.id,
    titulo: l.titulo,
    mensagem: l.mensagem,
    escopo: l.escopo,
    inicio: l.inicio,
    fim: l.fim,
    umaVez: l.uma_vez,
    ativo: l.ativo,
  }));

  const alunos = await alunosDoUsuario(supabase, userId);

  // Alvos: só os do próprio usuário (filtra por aluno e por recado), em lotes.
  const alvosPorRecado = new Map<string, Set<string>>();
  const idsDeAlunos = recados.filter((r) => r.escopo === "alunos").map((r) => r.id);
  if (idsDeAlunos.length > 0 && alunos.size > 0) {
    for (const lotePessoas of emLotes([...alunos], LOTE_IDS)) {
      for (const loteRecados of emLotes(idsDeAlunos, LOTE_IDS)) {
        const alvos = await lerTodas<{ recado_id: string; student_id: string }>((de, ate) =>
          supabase
            .from("recado_alunos")
            .select("recado_id, student_id")
            .in("student_id", lotePessoas)
            .in("recado_id", loteRecados)
            .range(de, ate),
        );
        for (const a of alvos) {
          const conjunto = alvosPorRecado.get(a.recado_id) ?? new Set<string>();
          conjunto.add(a.student_id);
          alvosPorRecado.set(a.recado_id, conjunto);
        }
      }
    }
  }

  // Leituras só importam para os de uma única vez.
  const leiturasDoUsuario = new Set<string>();
  const idsUmaVez = recados.filter((r) => r.umaVez).map((r) => r.id);
  for (const lote of emLotes(idsUmaVez, LOTE_IDS)) {
    const lidas = await lerTodas<{ recado_id: string }>((de, ate) =>
      supabase
        .from("recado_leituras")
        .select("recado_id")
        .eq("user_id", userId)
        .in("recado_id", lote)
        .range(de, ate),
    );
    for (const l of lidas) leiturasDoUsuario.add(l.recado_id);
  }

  return recadosParaExibir({
    recados,
    alvosPorRecado,
    alunosDoUsuario: alunos,
    leiturasDoUsuario,
    agora,
  }).map((r) => ({ id: r.id, titulo: r.titulo, mensagem: r.mensagem, umaVez: r.umaVez }));
}

export interface MarcarLidoDeps extends ListarDeps {
  recadoId: string;
}

/**
 * Grava que o usuário fechou o recado, de forma idempotente, SÓ se o recado de fato se aplica a ele agora.
 * Se não se aplica (ou não existe), não faz nada e não acusa erro: nada vaza sobre recados alheios.
 */
export async function marcarRecadoLido(deps: MarcarLidoDeps): Promise<void> {
  const { supabase, userId, recadoId } = deps;
  const pendentes = await listarRecadosPendentes(deps);
  if (!pendentes.some((r) => r.id === recadoId)) return;
  const { error } = await supabase
    .from("recado_leituras")
    .upsert(
      { recado_id: recadoId, user_id: userId },
      { onConflict: "recado_id,user_id", ignoreDuplicates: true },
    );
  if (error) throw error;
}

export interface CriarDeps {
  supabase: SupabaseClient;
  userId: string;
  /** Já validada por `validarNovoRecado`. */
  entrada: NovoRecado;
}

/** Grava o recado e seus alvos; se os alvos falharem, desfaz o recado para não deixar um recado "para todos" por engano. */
export async function criarRecadoAdmin(deps: CriarDeps): Promise<{ id: string }> {
  const { supabase, userId, entrada } = deps;

  const { data, error } = await supabase
    .from("recados")
    .insert({
      titulo: entrada.titulo,
      mensagem: entrada.mensagem,
      escopo: entrada.escopo,
      inicio: entrada.inicio,
      fim: entrada.fim,
      uma_vez: entrada.umaVez,
      ativo: true,
      created_by: userId,
    })
    .select("id")
    .single();
  if (error) throw error;
  const id = (data as { id: string } | null)?.id;
  if (!id) throw new Error("Não foi possível criar o recado.");

  if (entrada.escopo === "alunos") {
    const { error: erroAlvos } = await supabase
      .from("recado_alunos")
      .insert(entrada.studentIds.map((student_id) => ({ recado_id: id, student_id })));
    if (erroAlvos) {
      const { error: erroDesfazer } = await supabase.from("recados").delete().eq("id", id);
      if (erroDesfazer)
        console.error("[recados] não foi possível desfazer o recado sem alvos", erroDesfazer);
      throw erroAlvos;
    }
  }
  return { id };
}

export async function desativarRecadoAdmin(deps: {
  supabase: SupabaseClient;
  recadoId: string;
}): Promise<void> {
  const { error } = await deps.supabase
    .from("recados")
    .update({ ativo: false })
    .eq("id", deps.recadoId);
  if (error) throw error;
}
