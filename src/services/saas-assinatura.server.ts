// Server-only. Estado de cobrança do SaaS de UMA academia: status, plano e limite de alunos (fase 5a).
// Usa o cliente BRUTO (precisa do status ANTES de haver contexto de escrita).
import type { SupabaseClient } from "@supabase/supabase-js";
import { supabaseAdminBruto } from "@/integrations/supabase/client.server";
import { academiaSomenteLeitura, STATUS_DE_ACADEMIA, type Academia, type StatusDeAcademia } from "@/lib/academia";
import { verificarVagaDeAluno, type PlanoSaas, type VagaDeAluno } from "@/lib/saas-planos";
import { academiaDoContexto } from "@/lib/tenant.server";

type Cliente = Pick<SupabaseClient, "from">;

export interface EstadoDeCobranca {
  academia: Pick<Academia, "id" | "status" | "trialAte">;
  plano: PlanoSaas | null;
}

const TTL_MS = 60_000;
const cache = new Map<string, { estado: EstadoDeCobranca; ate: number }>();

export function limparCacheDeCobranca(academiaId?: string): void {
  if (academiaId) cache.delete(academiaId);
  else cache.clear();
}

export async function estadoDeCobranca(academiaId: string, admin: Cliente = supabaseAdminBruto as unknown as Cliente, agora: number = Date.now()): Promise<EstadoDeCobranca | null> {
  const guardado = cache.get(academiaId);
  if (guardado && guardado.ate > agora) return guardado.estado;

  const { data: a, error } = await admin.from("academias").select("id, status, trial_ate").eq("id", academiaId).maybeSingle();
  if (error || !a) return null;
  const linha = a as { id: string; status: string; trial_ate: string | null };
  // Status desconhecido é tratado como suspenso (falha fechado).
  const status = ((STATUS_DE_ACADEMIA as readonly string[]).includes(linha.status) ? linha.status : "suspensa") as StatusDeAcademia;

  let plano: PlanoSaas | null = null;
  const { data: ass } = await admin.from("academia_assinaturas").select("plano_codigo").eq("academia_id", academiaId).maybeSingle();
  const codigo = (ass as { plano_codigo?: string } | null)?.plano_codigo;
  if (codigo) {
    const { data: p } = await admin.from("saas_planos").select("codigo, nome, preco_centavos, limite_alunos").eq("codigo", codigo).maybeSingle();
    const pl = p as { codigo: string; nome: string; preco_centavos: number; limite_alunos: number | null } | null;
    if (pl) plano = { codigo: pl.codigo, nome: pl.nome, precoCentavos: pl.preco_centavos, limiteAlunos: pl.limite_alunos };
  }

  const estado: EstadoDeCobranca = { academia: { id: linha.id, status, trialAte: linha.trial_ate }, plano };
  cache.set(academiaId, { estado, ate: agora + TTL_MS });
  return estado;
}

/** A academia está em modo somente leitura? Erro ao consultar = NÃO bloqueia (a leitura de status nunca derruba o sistema). */
export async function academiaEstaSomenteLeitura(academiaId: string, admin?: Cliente, agora: Date = new Date()): Promise<boolean> {
  try {
    const estado = await estadoDeCobranca(academiaId, admin, agora.getTime());
    return estado ? academiaSomenteLeitura(estado.academia, agora) : false;
  } catch (e) {
    console.error("[saas] falha ao ler o status de cobrança:", e);
    return false;
  }
}

/** Status de aluno que ocupam vaga no plano. Quem saiu (inativo sem matrícula pendente, cancelado) não conta. */
export const STATUS_QUE_OCUPAM_VAGA = ["ativo", "inadimplente", "suspenso"] as const;

/**
 * Quantos alunos ocupam vaga: os ativos/inadimplentes/suspensos MAIS quem ainda está pagando a 1ª matrícula (inativo com
 * matrícula pendente), para uma leva de matrículas públicas não passar do limite quando todas pagarem.
 */
export async function contarAlunosQueOcupamVaga(admin: Cliente, academiaId: string): Promise<number> {
  const [ocupam, pendentes] = await Promise.all([
    admin.from("students").select("id", { count: "exact", head: true }).eq("academia_id", academiaId).in("status", [...STATUS_QUE_OCUPAM_VAGA]),
    admin
      .from("students")
      .select("id, enrollments!inner(id)", { count: "exact", head: true })
      .eq("academia_id", academiaId)
      .eq("status", "inativo")
      .eq("enrollments.status", "pendente"),
  ]);
  if (ocupam.error) throw ocupam.error;
  if (pendentes.error) throw pendentes.error;
  return (ocupam.count ?? 0) + (pendentes.count ?? 0);
}

/** Confere se a academia do contexto pode cadastrar mais um aluno (limite do plano e modo somente leitura). */
export async function conferirVagaDeAluno(admin: Cliente = supabaseAdminBruto as unknown as Cliente, academiaId: string | null = academiaDoContexto()): Promise<VagaDeAluno> {
  if (!academiaId) return { ok: true }; // sem contexto o cliente escopado já falha fechado
  const estado = await estadoDeCobranca(academiaId, admin);
  if (!estado) return { ok: true };
  return verificarVagaDeAluno(estado.academia, estado.plano, await contarAlunosQueOcupamVaga(admin, academiaId));
}

export async function exigirVagaDeAluno(admin?: Cliente, academiaId?: string | null): Promise<void> {
  const r = await conferirVagaDeAluno(admin, academiaId);
  if (!r.ok) throw Object.assign(new Error(r.mensagem), { statusCode: 402, motivo: r.motivo });
}

/** Mesma conferência para quem NÃO é da administração (matrícula pública): a mensagem não fala de plano nem de upgrade. */
export const MENSAGEM_SEM_VAGA_PUBLICA = "Esta academia não está aceitando novas matrículas no momento. Fale com a recepção.";
export async function exigirVagaDeAlunoPublica(admin?: Cliente, academiaId?: string | null): Promise<void> {
  const r = await conferirVagaDeAluno(admin, academiaId);
  if (!r.ok) throw Object.assign(new Error(MENSAGEM_SEM_VAGA_PUBLICA), { statusCode: 402, motivo: r.motivo });
}
