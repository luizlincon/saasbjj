// Server-only. Cobrança das academias pela conta Asaas do dono do SaaS (fase 5b).
// Cliente BRUTO de propósito: academias/assinaturas são tabelas globais e o webhook não tem contexto de academia.
import type { SupabaseClient } from "@supabase/supabase-js";
import { supabaseAdminBruto } from "@/integrations/supabase/client.server";
import { AsaasPlataforma } from "@/lib/payments/asaas-plataforma.server";
import { STATUS_DE_ACADEMIA, type StatusDeAcademia } from "@/lib/academia";
import { academiaDaReferencia, deveSuspender, eventoDeCobrancaDoSaas, primeiroVencimento, proximoStatus, referenciaDaAssinatura, valorEmReais } from "@/lib/saas-cobranca";
import { contarAlunosQueOcupamVaga, limparCacheDeCobranca } from "@/services/saas-assinatura.server";

type Cliente = Pick<SupabaseClient, "from">;
type Asaas = typeof AsaasPlataforma;

export interface DadosDoPagador {
  nome: string;
  email: string;
  cpfCnpj: string;
}

export interface ResultadoDaAssinatura {
  planoCodigo: string;
  linkDaFatura: string | null;
}

export async function assinarPlano(
  academiaId: string,
  planoCodigo: string,
  pagador: DadosDoPagador,
  admin: Cliente = supabaseAdminBruto as unknown as Cliente,
  asaas: Asaas = AsaasPlataforma,
  agora: Date = new Date(),
): Promise<ResultadoDaAssinatura> {
  const { data: plano } = await admin.from("saas_planos").select("codigo, nome, preco_centavos, limite_alunos, ativo").eq("codigo", planoCodigo).maybeSingle();
  const p = plano as { codigo: string; nome: string; preco_centavos: number; limite_alunos: number | null; ativo: boolean } | null;
  if (!p || !p.ativo) throw new Error("Plano não encontrado.");

  const { data: ac } = await admin.from("academias").select("id, nome, status, trial_ate").eq("id", academiaId).maybeSingle();
  const academia = ac as { id: string; nome: string; status: StatusDeAcademia; trial_ate: string | null } | null;
  if (!academia) throw new Error("Academia não encontrada.");

  // Nunca troca para um plano menor do que o número de alunos que a academia já tem.
  if (p.limite_alunos !== null) {
    const alunos = await contarAlunosQueOcupamVaga(admin, academiaId);
    if (alunos > p.limite_alunos) throw new Error(`A academia tem ${alunos} alunos e o plano ${p.nome} comporta até ${p.limite_alunos}. Escolha um plano maior.`);
  }

  const { data: atual } = await admin.from("academia_assinaturas").select("asaas_customer_id, asaas_subscription_id").eq("academia_id", academiaId).maybeSingle();
  const a = atual as { asaas_customer_id: string | null; asaas_subscription_id: string | null } | null;
  // Plano grátis: sem cliente nem assinatura no Asaas; se havia assinatura paga, ela é cancelada.
  if (p.preco_centavos === 0) {
    if (a?.asaas_subscription_id) await asaas.cancelarAssinatura(a.asaas_subscription_id);
    const { error: erroGratis } = await admin.from("academia_assinaturas").upsert(
      { academia_id: academiaId, plano_codigo: p.codigo, asaas_customer_id: a?.asaas_customer_id ?? null, asaas_subscription_id: null, atualizado_em: agora.toISOString() },
      { onConflict: "academia_id" },
    );
    if (erroGratis) throw erroGratis;
    if (academia.status !== "ativa") await admin.from("academias").update({ status: "ativa", inadimplente_desde: null }).eq("id", academiaId);
    limparCacheDeCobranca(academiaId);
    return { planoCodigo: p.codigo, linkDaFatura: null };
  }
  if (pagador.nome.trim().length < 2 || !/^\S+@\S+\.\S+$/.test(pagador.email) || ![11, 14].includes(pagador.cpfCnpj.length)) throw new Error("Informe nome, e-mail e CPF ou CNPJ de quem paga.");

  const descricao = `FlowFight Academy — plano ${p.nome} (${academia.nome})`;
  const valor = valorEmReais(p.preco_centavos);
  const referencia = referenciaDaAssinatura(academiaId);

  let clienteId = a?.asaas_customer_id ?? null;
  let assinaturaId = a?.asaas_subscription_id ?? null;
  if (assinaturaId) {
    await asaas.atualizarAssinatura(assinaturaId, { value: valor, description: descricao });
  } else {
    if (!clienteId) clienteId = (await asaas.criarCliente({ name: pagador.nome, email: pagador.email, cpfCnpj: pagador.cpfCnpj, externalReference: referencia })).id;
    const venc = primeiroVencimento(academia.trial_ate, agora);
    assinaturaId = (await asaas.criarAssinatura({ customer: clienteId, value: valor, nextDueDate: venc, description: descricao, externalReference: referencia })).id;
  }

  const { error } = await admin.from("academia_assinaturas").upsert(
    { academia_id: academiaId, plano_codigo: p.codigo, asaas_customer_id: clienteId, asaas_subscription_id: assinaturaId, atualizado_em: agora.toISOString() },
    { onConflict: "academia_id" },
  );
  if (error) throw error;

  // Conta cancelada que assina de novo volta ao teste/ativa pelo pagamento; aqui só reabre o acesso até a 1ª fatura.
  if (academia.status === "cancelada") await admin.from("academias").update({ status: "inadimplente", inadimplente_desde: agora.toISOString() }).eq("id", academiaId);
  limparCacheDeCobranca(academiaId);

  let linkDaFatura: string | null = null;
  try {
    linkDaFatura = (await asaas.faturas(assinaturaId))[0]?.invoiceUrl ?? null;
  } catch {
    /* o link é só conveniência: a fatura também chega por e-mail do Asaas */
  }
  return { planoCodigo: p.codigo, linkDaFatura };
}

interface CorpoDoWebhook {
  event?: string;
  payment?: { externalReference?: string | null; subscription?: string | null };
  subscription?: { id?: string; externalReference?: string | null };
}

export type ResultadoDoEvento = { tratado: false } | { tratado: true; academiaId: string; de: StatusDeAcademia; para: StatusDeAcademia | null };

/** Aplica um evento do Asaas da PLATAFORMA ao status da academia. Evento de outro assunto é ignorado. */
export async function aplicarEventoDeCobranca(corpo: CorpoDoWebhook, admin: Cliente = supabaseAdminBruto as unknown as Cliente, agora: Date = new Date()): Promise<ResultadoDoEvento> {
  const evento = corpo.event ?? "";
  if (!eventoDeCobrancaDoSaas(evento)) return { tratado: false };

  let academiaId = academiaDaReferencia(corpo.payment?.externalReference) ?? academiaDaReferencia(corpo.subscription?.externalReference);
  if (!academiaId) {
    const subId = corpo.payment?.subscription ?? corpo.subscription?.id ?? null;
    if (subId) {
      const { data } = await admin.from("academia_assinaturas").select("academia_id").eq("asaas_subscription_id", subId).maybeSingle();
      academiaId = (data as { academia_id?: string } | null)?.academia_id ?? null;
    }
  }
  if (!academiaId) return { tratado: false };

  const { data: ac } = await admin.from("academias").select("status").eq("id", academiaId).maybeSingle();
  const bruto = (ac as { status?: string } | null)?.status;
  if (!bruto) return { tratado: false };
  const de = ((STATUS_DE_ACADEMIA as readonly string[]).includes(bruto) ? bruto : "suspensa") as StatusDeAcademia;

  const para = proximoStatus(de, evento);
  if (para) {
    const campos: Record<string, unknown> = { status: para };
    if (para === "inadimplente") campos["inadimplente_desde"] = agora.toISOString();
    if (para === "ativa") campos["inadimplente_desde"] = null;
    const { error } = await admin.from("academias").update(campos).eq("id", academiaId);
    if (error) throw error;
    limparCacheDeCobranca(academiaId);
  }
  return { tratado: true, academiaId, de, para };
}

/** Passa a somente leitura (suspensa) quem está inadimplente além da carência. Chamar periodicamente. */
export async function suspenderInadimplentes(admin: Cliente = supabaseAdminBruto as unknown as Cliente, agora: Date = new Date()): Promise<string[]> {
  const { data, error } = await admin.from("academias").select("id, inadimplente_desde").eq("status", "inadimplente");
  if (error) throw error;
  const suspensas: string[] = [];
  for (const l of (data as { id: string; inadimplente_desde: string | null }[] | null) ?? []) {
    if (!deveSuspender(l.inadimplente_desde, agora)) continue;
    const { error: e } = await admin.from("academias").update({ status: "suspensa" }).eq("id", l.id).eq("status", "inadimplente");
    if (e) throw e;
    limparCacheDeCobranca(l.id);
    suspensas.push(l.id);
  }
  return suspensas;
}
