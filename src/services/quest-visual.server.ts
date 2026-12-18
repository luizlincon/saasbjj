import type { SupabaseClient } from "@supabase/supabase-js";
import { SLOTS, type Slot } from "@/lib/quest-baus";
import { alunosDoUsuario } from "./frequencia.server";

/**
 * Personalização do Gorila (FlowFight Quest, Fase 7). O cliente é o de serviço: o escopo ao aluno é feito aqui (`alunosDoUsuario`) e o
 * navegador nunca escolhe o tipo da peça (vem do próprio item, no banco). A posse é conferida pelo banco (`equipar_item` e a chave
 * estrangeira com a coleção). Itens são cosméticos: nada aqui toca em faixa, grau ou graduação.
 */

export type ResultadoEquipar =
  { ok: true } | { ok: false; motivo: "nao_encontrado" | "nao_possui" | "item_invalido" };

/** O aluno precisa ser do próprio usuário ou dependente dele; senão, "não encontrado" (sem revelar se existe). */
async function alunoPermitido(
  supabase: SupabaseClient,
  userId: string,
  studentId: string,
): Promise<boolean> {
  const alunos = await alunosDoUsuario({ supabase, userId });
  return alunos.some((a) => a.id === studentId);
}

/** Equipa UM item do aluno (troca a peça do mesmo tipo). O banco confere que o aluno tem o item. */
export async function equiparItemDoUsuario(deps: {
  supabase: SupabaseClient;
  userId: string;
  studentId: string;
  itemId: string;
}): Promise<ResultadoEquipar> {
  if (!(await alunoPermitido(deps.supabase, deps.userId, deps.studentId)))
    return { ok: false, motivo: "nao_encontrado" };
  const r = await deps.supabase.rpc("equipar_item", {
    _student: deps.studentId,
    _item: deps.itemId,
  });
  if (r.error) throw r.error;
  if (r.data === "ok") return { ok: true };
  if (r.data === "nao_possui") return { ok: false, motivo: "nao_possui" };
  return { ok: false, motivo: "item_invalido" };
}

/** Tira a peça de um tipo. Repetir é inofensivo. */
export async function desequiparSlotDoUsuario(deps: {
  supabase: SupabaseClient;
  userId: string;
  studentId: string;
  slot: Slot;
}): Promise<ResultadoEquipar> {
  if (!SLOTS.includes(deps.slot)) return { ok: false, motivo: "item_invalido" };
  if (!(await alunoPermitido(deps.supabase, deps.userId, deps.studentId)))
    return { ok: false, motivo: "nao_encontrado" };
  const r = await deps.supabase.rpc("desequipar_slot", {
    _student: deps.studentId,
    _slot: deps.slot,
  });
  if (r.error) throw r.error;
  return { ok: true };
}
