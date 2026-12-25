// Server-only. Cobrança das academias pela conta Asaas do dono do SaaS (fase 5b).
// Cliente BRUTO de propósito: academias/assinaturas são tabelas globais e o webhook não tem contexto de academia.
//
// P0 dinheiro (2026-12-24):
// - Assinar grava a INTENÇÃO antes de falar com o Asaas e reconcilia por externalReference no retry:
//   processo que cai no meio não cria segunda assinatura/cliente cobrando em dobro.
// - Plano grátis NÃO regulariza academia inadimplente/suspensa/cancelada, e a assinatura paga só é cancelada
//   depois de gravar o grátis (com a intenção de cancelamento guardada para o retry terminar o serviço).
// - Conta cancelada que reassina só volta a operar depois do 1º pagamento (webhook da assinatura atual).
// - Webhook: dedup/claim por evento, evento de assinatura que não é a atual é ignorado TAMBÉM no pagamento OK
//   (replay antigo não reativa), atraso de fatura antiga não rebaixa quem está em dia, transição com CAS e
//   valor conferido contra o plano (e reconsultado no Asaas quando a rota passa a dependência).
import type { SupabaseClient } from "@supabase/supabase-js";
import { supabaseAdminBruto } from "@/integrations/supabase/client.server";
import { AsaasPlataforma } from "@/lib/payments/asaas-plataforma.server";
import { STATUS_DE_ACADEMIA, type StatusDeAcademia } from "@/lib/academia";
import { academiaDaReferencia, deveSuspender, eventoDeCancelamento, eventoDeCobrancaDoSaas, eventoDePagamentoOk, primeiroVencimento, proximoStatus, referenciaDaAssinatura, valorEmReais } from "@/lib/saas-cobranca";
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

const assinaturasEmAndamento = new Map<string, Promise<unknown>>();

/** Tabela/coluna ainda não migrada neste banco: segue sem a proteção nova (e avisa), nunca quebra a cobrança. */
function semMigration(error: unknown): boolean {
  const e = error as { code?: string; message?: string } | null;
  return e?.code === "42P01" || e?.code === "42703" || e?.code === "PGRST204" || e?.code === "PGRST205" || /does not exist|schema cache/i.test(e?.message ?? "");
}

/**
 * Uma chamada por vez por academia (duplo clique, outra aba): a segunda espera a primeira terminar e,
 * ao rodar, já enxerga a assinatura criada, então atualiza em vez de criar outra e cobrar em dobro.
 * (Vale por processo; entre processos, a intenção + reconciliação por referência seguram o retry.)
 */
export async function assinarPlano(
  academiaId: string,
  planoCodigo: string,
  pagador: DadosDoPagador,
  admin: Cliente = supabaseAdminBruto as unknown as Cliente,
  asaas: Asaas = AsaasPlataforma,
  agora: Date = new Date(),
): Promise<ResultadoDaAssinatura> {
  const anterior = assinaturasEmAndamento.get(academiaId) ?? Promise.resolve();
  const minha = anterior.catch(() => undefined).then(() => assinarPlanoSemTrava(academiaId, planoCodigo, pagador, admin, asaas, agora));
  assinaturasEmAndamento.set(academiaId, minha);
  try {
    return await minha;
  } finally {
    if (assinaturasEmAndamento.get(academiaId) === minha) assinaturasEmAndamento.delete(academiaId);
  }
}

interface LinhaAssinatura {
  plano_codigo?: string | null;
  asaas_customer_id: string | null;
  asaas_subscription_id: string | null;
  intencao_plano_codigo?: string | null;
  intencao_assinatura_cancelar?: string | null;
}

async function assinarPlanoSemTrava(
  academiaId: string,
  planoCodigo: string,
  pagador: DadosDoPagador,
  admin: Cliente = supabaseAdminBruto as unknown as Cliente,
  asaas: Asaas = AsaasPlataforma,
  agora: Date = new Date(),
): Promise<ResultadoDaAssinatura> {
  const { data: plano, error: ePlano } = await admin.from("saas_planos").select("codigo, nome, preco_centavos, limite_alunos, ativo").eq("codigo", planoCodigo).maybeSingle();
  if (ePlano) throw ePlano;
  const p = plano as { codigo: string; nome: string; preco_centavos: number; limite_alunos: number | null; ativo: boolean } | null;
  if (!p || !p.ativo) throw new Error("Plano não encontrado.");

  const { data: ac, error: eAc } = await admin.from("academias").select("id, nome, status, trial_ate").eq("id", academiaId).maybeSingle();
  if (eAc) throw eAc;
  const academia = ac as { id: string; nome: string; status: StatusDeAcademia; trial_ate: string | null } | null;
  if (!academia) throw new Error("Academia não encontrada.");

  // Nunca troca para um plano menor do que o número de alunos que a academia já tem.
  if (p.limite_alunos !== null) {
    const alunos = await contarAlunosQueOcupamVaga(admin, academiaId);
    if (alunos > p.limite_alunos) throw new Error(`A academia tem ${alunos} alunos e o plano ${p.nome} comporta até ${p.limite_alunos}. Escolha um plano maior.`);
  }

  const { data: atual, error: eAtual } = await admin
    .from("academia_assinaturas")
    .select("plano_codigo, asaas_customer_id, asaas_subscription_id, intencao_plano_codigo, intencao_assinatura_cancelar")
    .eq("academia_id", academiaId)
    .maybeSingle();
  // Banco sem a migration P0: lê só as colunas antigas e segue (sem intenção/reconciliação por intenção).
  let a = atual as LinhaAssinatura | null;
  if (eAtual && semMigration(eAtual)) {
    console.warn("[saas] migration P0 de dinheiro pendente: assinando sem intenção gravada");
    const { data } = await admin.from("academia_assinaturas").select("plano_codigo, asaas_customer_id, asaas_subscription_id").eq("academia_id", academiaId).maybeSingle();
    a = data as LinhaAssinatura | null;
  } else if (eAtual) throw eAtual;

  const gravarAssinatura = async (campos: Record<string, unknown>) => {
    const { error } = await admin.from("academia_assinaturas").upsert({ academia_id: academiaId, atualizado_em: agora.toISOString(), ...campos }, { onConflict: "academia_id" });
    if (error && semMigration(error)) {
      // Sem as colunas novas: grava só o que o banco conhece.
      const { intencao_plano_codigo: _i, intencao_assinatura_cancelar: _c, intencao_em: _e, ...antigos } = campos;
      // Sem migration e sem plano vigente, NÃO grava a intenção: plano_codigo antigo é NOT NULL e gravar o
      // plano pretendido concederia o limite dele antes do pagamento. A reconciliação por referência cobre o retry.
      if (antigos["plano_codigo"] == null) return;
      const { error: e2 } = await admin.from("academia_assinaturas").upsert({ academia_id: academiaId, atualizado_em: agora.toISOString(), ...antigos }, { onConflict: "academia_id" });
      if (e2) throw e2;
      return;
    }
    if (error) throw error;
  };

  // Plano grátis: sem cliente nem assinatura no Asaas.
  if (p.preco_centavos === 0) {
    // Grátis não apaga dívida: inadimplente/suspensa/cancelada regulariza pagando, não trocando de plano.
    if (academia.status === "inadimplente" || academia.status === "suspensa" || academia.status === "cancelada") {
      throw new Error("Regularize a assinatura atual antes de mudar para o plano gratuito.");
    }
    const cancelar = a?.intencao_assinatura_cancelar ?? a?.asaas_subscription_id ?? null;
    // Grava o grátis (e a intenção de cancelar) ANTES de cancelar no Asaas: se o processo cair, o retry
    // enxerga a intenção e termina o cancelamento; o webhook da assinatura antiga é ignorado (não é a atual).
    await gravarAssinatura({
      plano_codigo: p.codigo,
      asaas_customer_id: a?.asaas_customer_id ?? null,
      asaas_subscription_id: null,
      intencao_plano_codigo: null,
      intencao_assinatura_cancelar: cancelar,
      intencao_em: cancelar ? agora.toISOString() : null,
    });
    if (cancelar) {
      await asaas.cancelarAssinatura(cancelar);
      await gravarAssinatura({
        plano_codigo: p.codigo,
        asaas_customer_id: a?.asaas_customer_id ?? null,
        asaas_subscription_id: null,
        intencao_plano_codigo: null,
        intencao_assinatura_cancelar: null,
        intencao_em: null,
      });
    }
    if (academia.status === "trial") {
      const { error } = await admin.from("academias").update({ status: "ativa", inadimplente_desde: null }).eq("id", academiaId).eq("status", "trial");
      if (error) throw error;
    }
    limparCacheDeCobranca(academiaId);
    return { planoCodigo: p.codigo, linkDaFatura: null };
  }
  if (pagador.nome.trim().length < 2 || !/^\S+@\S+\.\S+$/.test(pagador.email) || ![11, 14].includes(pagador.cpfCnpj.length)) throw new Error("Informe nome, e-mail e CPF ou CNPJ de quem paga.");

  const descricao = `FlowFight Academy — plano ${p.nome} (${academia.nome})`;
  const valor = valorEmReais(p.preco_centavos);
  const referencia = referenciaDaAssinatura(academiaId);

  // Intenção ANTES do Asaas: se cair depois de criar lá e antes de gravar aqui, o retry reconcilia pela
  // referência em vez de criar outra assinatura. O plano vigente só muda na gravação final.
  await gravarAssinatura({
    // A2: intenção NÃO concede o plano novo. Sem linha prévia, plano vigente fica NULL (trial/grátis segue
    // valendo em estadoDeCobranca e no trigger de limite) até a gravação final/pagamento confirmar.
    plano_codigo: a?.plano_codigo ?? null,
    asaas_customer_id: a?.asaas_customer_id ?? null,
    asaas_subscription_id: a?.asaas_subscription_id ?? null,
    intencao_plano_codigo: p.codigo,
    intencao_assinatura_cancelar: a?.intencao_assinatura_cancelar ?? null,
    intencao_em: agora.toISOString(),
  });

  let clienteId = a?.asaas_customer_id ?? null;
  // Conta cancelada: a assinatura antiga foi apagada no Asaas; atualizá-la dá erro, então cria uma nova.
  let assinaturaId = academia.status === "cancelada" ? null : (a?.asaas_subscription_id ?? null);
  if (assinaturaId) {
    await asaas.atualizarAssinatura(assinaturaId, { value: valor, description: descricao });
  } else {
    // Reconcilia órfã de uma tentativa anterior que criou no Asaas e caiu antes de gravar aqui.
    const orfas = typeof asaas.assinaturasPorReferencia === "function" ? await asaas.assinaturasPorReferencia(referencia).catch(() => []) : [];
    const orfa = orfas.find((o) => o.status !== "INACTIVE" && o.id !== a?.asaas_subscription_id);
    if (orfa) {
      assinaturaId = orfa.id;
      clienteId = clienteId ?? orfa.customer ?? null;
      await asaas.atualizarAssinatura(assinaturaId, { value: valor, description: descricao });
    } else {
      if (!clienteId && typeof asaas.clientesPorReferencia === "function") {
        clienteId = (await asaas.clientesPorReferencia(referencia).catch(() => []))[0]?.id ?? null;
      }
      if (!clienteId) clienteId = (await asaas.criarCliente({ name: pagador.nome, email: pagador.email, cpfCnpj: pagador.cpfCnpj, externalReference: referencia })).id;
      const venc = primeiroVencimento(academia.trial_ate, agora);
      assinaturaId = (await asaas.criarAssinatura({ customer: clienteId, value: valor, nextDueDate: venc, description: descricao, externalReference: referencia })).id;
    }
  }

  await gravarAssinatura({
    plano_codigo: p.codigo,
    asaas_customer_id: clienteId,
    asaas_subscription_id: assinaturaId,
    intencao_plano_codigo: null,
    intencao_assinatura_cancelar: null,
    intencao_em: null,
  });

  // Conta cancelada que reassina continua cancelada (somente leitura) até o 1º pagamento cair no webhook.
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
  id?: string | null;
  event?: string;
  payment?: {
    id?: string | null;
    value?: number | null;
    dueDate?: string | null;
    paymentDate?: string | null;
    externalReference?: string | null;
    subscription?: string | null;
  };
  subscription?: { id?: string; externalReference?: string | null };
}

export type ResultadoDoEvento = { tratado: false } | { tratado: true; academiaId: string; de: StatusDeAcademia; para: StatusDeAcademia | null };

export interface DepsDoEvento {
  /** Reconsulta o pagamento no Asaas (a rota passa; testes podem omitir). */
  buscarPagamento?: ((id: string) => Promise<{ value?: number; status?: string; subscription?: string | null } | null>) | undefined;
}

const CLAIM_VELHO_MS = 10 * 60_000;

/**
 * Dedup/claim do evento em saas_eventos_cobranca. Devolve false se já processado ou em processamento
 * concorrente recente. Sem a tabela (migration pendente), segue sem dedup e avisa.
 */
async function reivindicarEvento(admin: Cliente, eventoId: string, academiaId: string, corpo: CorpoDoWebhook, agora: Date): Promise<boolean> {
  const linha = {
    evento_id: eventoId,
    academia_id: academiaId,
    evento: corpo.event ?? "",
    pagamento_id: corpo.payment?.id ?? null,
    assinatura_id: corpo.payment?.subscription ?? corpo.subscription?.id ?? null,
    status: "processando",
    atualizado_em: agora.toISOString(),
  };
  const { error } = await admin.from("saas_eventos_cobranca").insert(linha);
  if (!error) return true;
  if (semMigration(error)) {
    console.warn("[saas] migration P0 de dinheiro pendente: webhook sem dedup de evento");
    return true;
  }
  if ((error as { code?: string }).code !== "23505") throw error;
  const { data } = await admin.from("saas_eventos_cobranca").select("status, atualizado_em").eq("evento_id", eventoId).maybeSingle();
  const anterior = data as { status?: string; atualizado_em?: string } | null;
  if (!anterior || anterior.status === "processado") return false;
  const velho = anterior.status === "falhou" || agora.getTime() - new Date(anterior.atualizado_em ?? 0).getTime() > CLAIM_VELHO_MS;
  if (!velho) return false;
  const { data: claimed, error: eClaim } = await admin
    .from("saas_eventos_cobranca")
    .update({ status: "processando", atualizado_em: agora.toISOString() })
    .eq("evento_id", eventoId)
    .eq("status", anterior.status)
    .eq("atualizado_em", anterior.atualizado_em)
    .select("evento_id");
  if (eClaim) throw eClaim;
  return Array.isArray(claimed) ? claimed.length > 0 : true;
}

async function fecharEvento(admin: Cliente, eventoId: string, status: "processado" | "falhou", agora: Date): Promise<void> {
  const { error } = await admin.from("saas_eventos_cobranca").update({ status, atualizado_em: agora.toISOString() }).eq("evento_id", eventoId);
  if (error && !semMigration(error)) console.error("[saas] não consegui fechar o evento de cobrança:", eventoId, error);
}

/** Aplica um evento do Asaas da PLATAFORMA ao status da academia. Evento de outro assunto é ignorado. */
export async function aplicarEventoDeCobranca(
  corpo: CorpoDoWebhook,
  admin: Cliente = supabaseAdminBruto as unknown as Cliente,
  agora: Date = new Date(),
  deps: DepsDoEvento = {},
): Promise<ResultadoDoEvento> {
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

  const eventoId = corpo.id ?? `${evento}:${corpo.payment?.id ?? corpo.subscription?.id ?? "sem-id"}`;
  if (!(await reivindicarEvento(admin, eventoId, academiaId, corpo, agora))) return { tratado: false };

  try {
    const resultado = await aplicarEventoReivindicado(corpo, admin, agora, deps, academiaId);
    await fecharEvento(admin, eventoId, "processado", agora);
    return resultado;
  } catch (e) {
    await fecharEvento(admin, eventoId, "falhou", agora);
    throw e;
  }
}

async function aplicarEventoReivindicado(corpo: CorpoDoWebhook, admin: Cliente, agora: Date, deps: DepsDoEvento, academiaId: string): Promise<ResultadoDoEvento> {
  const evento = corpo.event ?? "";
  const subDoEvento = corpo.payment?.subscription ?? corpo.subscription?.id ?? null;
  const pagamentoOk = eventoDePagamentoOk(evento);

  const { data: linha, error: eLinha } = await admin
    .from("academia_assinaturas")
    .select("plano_codigo, asaas_subscription_id, ultimo_pagamento_id, ultimo_pagamento_em, intencao_plano_codigo, intencao_assinatura_cancelar")
    .eq("academia_id", academiaId)
    .maybeSingle();
  let l = linha as { plano_codigo?: string | null; asaas_subscription_id?: string | null; ultimo_pagamento_id?: string | null; ultimo_pagamento_em?: string | null; intencao_plano_codigo?: string | null; intencao_assinatura_cancelar?: string | null } | null;
  if (eLinha && semMigration(eLinha)) {
    const { data } = await admin.from("academia_assinaturas").select("plano_codigo, asaas_subscription_id, ultimo_pagamento_id").eq("academia_id", academiaId).maybeSingle();
    l = data as typeof l;
  } else if (eLinha) throw eLinha;

  // Evento de assinatura que não é a ATUAL: só sela processado se for comprovadamente obsoleto (atual é outra,
  // ou é a que está sendo cancelada ao ir para o grátis, ou não há intenção em curso). Se pode ser corrida —
  // sem linha, ou intenção gravada e assinatura nova ainda não gravada — lança p/ o Asaas reenviar (falhou).
  if (subDoEvento && (l?.asaas_subscription_id ?? null) !== subDoEvento) {
    const obsoletoComprovado =
      (l?.asaas_subscription_id ?? null) !== null || l?.intencao_assinatura_cancelar === subDoEvento || (l != null && !l.intencao_plano_codigo);
    if (obsoletoComprovado) return { tratado: false };
    throw new Error(`Evento de assinatura ainda não gravada (${subDoEvento}); reprocessar.`);
  }
  if (!subDoEvento && eventoDeCancelamento(evento)) return { tratado: false };
  // Replay do último pagamento já aplicado / atraso da fatura que já foi paga.
  if (corpo.payment?.id && corpo.payment.id === l?.ultimo_pagamento_id) return { tratado: false };
  // Atraso de fatura antiga (vencimento até a data do último pagamento) não rebaixa quem está em dia.
  if (!pagamentoOk && corpo.payment?.dueDate && l?.ultimo_pagamento_em && corpo.payment.dueDate <= l.ultimo_pagamento_em) {
    return { tratado: false };
  }

  // Valor conferido contra o plano vigente; pagamento de outro valor não ativa (pode ser de outro produto).
  const planoEsperado = l?.intencao_plano_codigo ?? l?.plano_codigo;
  if (pagamentoOk && typeof corpo.payment?.value === "number" && planoEsperado) {
    const { data: plano } = await admin.from("saas_planos").select("preco_centavos").eq("codigo", planoEsperado).maybeSingle();
    const preco = (plano as { preco_centavos?: number } | null)?.preco_centavos;
    if (typeof preco === "number" && Math.abs(corpo.payment.value - valorEmReais(preco)) > 0.01) {
      // Valor divergente pode ser corrida (plano/troca ainda não gravados): NÃO sela processado, pede retry.
      console.error("[saas] pagamento com valor diferente do plano; reprocessar:", academiaId, corpo.payment.id);
      throw new Error("Valor do pagamento diverge do plano; reprocessar.");
    }
  }
  // Reconsulta no Asaas quando a rota passa a dependência: payload sozinho não ativa conta.
  if (pagamentoOk && corpo.payment?.id && deps.buscarPagamento) {
    const real = await deps.buscarPagamento(corpo.payment.id);
    if (!real || !["RECEIVED", "CONFIRMED", "RECEIVED_IN_CASH"].includes(real.status ?? "")) {
      // Terminal comprovado (estornado/excluído/chargeback) é obsoleto: sela. PENDING/não achado/desconhecido
      // é corrida ou divergência: lança p/ retry, nunca sela processado sem aplicar.
      if (real && ["REFUNDED", "DELETED", "CHARGEBACK_REQUESTED", "CHARGEBACK_DISPUTE", "AWAITING_CHARGEBACK_REVERSAL"].includes(real.status ?? "")) {
        return { tratado: false };
      }
      console.error("[saas] pagamento não confirmado na reconsulta ao Asaas; reprocessar:", academiaId, corpo.payment.id, real?.status);
      throw new Error("Pagamento não confirmado na reconsulta ao Asaas; reprocessar.");
    }
    if (subDoEvento && real.subscription && real.subscription !== subDoEvento) {
      throw new Error("Assinatura do pagamento reconsultado diverge do evento; reprocessar.");
    }
  }

  const { data: ac, error: eAc } = await admin.from("academias").select("status").eq("id", academiaId).maybeSingle();
  if (eAc) throw eAc;
  const bruto = (ac as { status?: string } | null)?.status;
  if (!bruto) throw new Error("Academia do evento ainda não encontrada; reprocessar.");
  const de = ((STATUS_DE_ACADEMIA as readonly string[]).includes(bruto) ? bruto : "suspensa") as StatusDeAcademia;

  const para = proximoStatus(de, evento);
  if (para) {
    const campos: Record<string, unknown> = { status: para };
    if (para === "inadimplente") campos["inadimplente_desde"] = agora.toISOString();
    if (para === "ativa") campos["inadimplente_desde"] = null;
    // CAS: só transiciona se o status continua o que lemos (evento concorrente não sobrescreve).
    const { data: mudadas, error } = await admin.from("academias").update(campos).eq("id", academiaId).eq("status", bruto).select("id");
    if (error) throw error;
    if (Array.isArray(mudadas) && mudadas.length === 0) throw new Error("Status da academia mudou durante o webhook; reprocessar.");
    limparCacheDeCobranca(academiaId);
  }
  if (pagamentoOk && corpo.payment?.id) {
    const campos: Record<string, unknown> = {
      ultimo_pagamento_id: corpo.payment.id,
      ultimo_pagamento_em: corpo.payment.paymentDate ?? corpo.payment.dueDate ?? agora.toISOString().slice(0, 10),
    };
    const { error } = await admin.from("academia_assinaturas").update(campos).eq("academia_id", academiaId);
    if (error && semMigration(error)) {
      await admin.from("academia_assinaturas").update({ ultimo_pagamento_id: corpo.payment.id }).eq("academia_id", academiaId);
    } else if (error) throw error;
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
