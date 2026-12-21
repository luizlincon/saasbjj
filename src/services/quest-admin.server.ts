import type { SupabaseClient } from "@supabase/supabase-js";
import {
  AJUSTE_MAXIMO,
  MENSAGEM_DO_AJUSTE,
  MOTIVO_MAXIMO,
  MOTIVO_MINIMO,
  type MotivoDeRecusaDoAjuste,
} from "@/lib/quest-ajuste";

/**
 * Ajuste manual de GÁS pela administração (Fase 9). O cliente é o de serviço e quem chama já conferiu que é administração.
 * Tudo é validado ANTES de chamar o banco e o banco confere de novo (`ajustar_gas`): quantidade de 1 a 1000 (positiva ou negativa), motivo
 * obrigatório, saldo nunca negativo. O ajuste entra no extrato (origem "ajuste") e na auditoria, com quem fez e por quê.
 */

export { AJUSTE_MAXIMO, MENSAGEM_DO_AJUSTE, MOTIVO_MAXIMO, MOTIVO_MINIMO };

export type ResultadoDoAjuste = { ok: true } | { ok: false; motivo: MotivoDeRecusaDoAjuste };

export async function ajustarGas(deps: {
  supabase: SupabaseClient;
  ator: string;
  studentId: string;
  quantidade: number;
  motivo: string;
}): Promise<ResultadoDoAjuste> {
  const motivo = deps.motivo.trim();
  if (
    !Number.isInteger(deps.quantidade) ||
    deps.quantidade === 0 ||
    Math.abs(deps.quantidade) > AJUSTE_MAXIMO
  )
    return { ok: false, motivo: "quantidade_invalida" };
  if (motivo.length < MOTIVO_MINIMO) return { ok: false, motivo: "motivo_curto" };

  // A função SQL ignora academias (SECURITY DEFINER): confere antes, com consulta escopada, que o aluno é desta academia.
  const dono = await deps.supabase.from("students").select("id").eq("id", deps.studentId).maybeSingle();
  if (dono.error) throw dono.error;
  if (!dono.data) return { ok: false, motivo: "aluno_nao_encontrado" };

  const r = await deps.supabase.rpc("ajustar_gas", {
    _student: deps.studentId,
    _quantidade: deps.quantidade,
    _motivo: motivo.slice(0, MOTIVO_MAXIMO),
    _ator: deps.ator,
  });
  if (r.error) throw r.error;
  if (r.data === "ok") return { ok: true };
  if (
    r.data === "aluno_nao_encontrado" ||
    r.data === "saldo_insuficiente" ||
    r.data === "quantidade_invalida" ||
    r.data === "motivo_curto"
  )
    return { ok: false, motivo: r.data };
  throw new Error(`Resposta inesperada do ajuste de GÁS: ${String(r.data)}`);
}
