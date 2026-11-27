import type { SupabaseClient } from "@supabase/supabase-js";
import {
  deveCobrarAgora,
  ehReferenciaConsorcio,
  formaDoAsaas,
  montarParcelas,
  referenciaAsaas,
} from "@/lib/consorcio/financeiro";
import { calcularDesistencia } from "@/lib/consorcio/regras";

/**
 * Financeiro do Clube do Kimono, no servidor. Tudo aqui é SEPARADO das mensalidades: lê e grava só `consortium_*`,
 * identifica no Asaas por `externalReference = consorcio:<id da parcela>` e nunca toca `charges`, presença ou régua.
 */

type Linha = Record<string, any>;

export interface AsaasConsorcio {
  getOrCreateCustomer(d: {
    name: string;
    cpfCnpj: string;
    email: string | undefined;
    mobilePhone: string | undefined;
  }): Promise<{ id: string }>;
  createPayment(d: {
    customer: string;
    billingType: "PIX" | "UNDEFINED";
    value: number;
    dueDate: string;
    description: string;
    externalReference: string;
    fine?: { value: number };
    interest?: { value: number };
  }): Promise<{ id: string; invoiceUrl?: string | null; pixQrCode?: string | null; pixCopyPaste?: string | null }>;
  deletePayment(id: string): Promise<unknown>;
  receiveInCash(id: string, d: { paymentDate: string; value: number; notifyCustomer: boolean }): Promise<unknown>;
}

export interface Deps {
  supabase: SupabaseClient;
  asaas: AsaasConsorcio;
  /** Multa e juros das Configurações (campos prontos para o Asaas); vazio se não houver. */
  camposAtraso?: () => Promise<{ fine?: { value: number }; interest?: { value: number } }>;
}

const INATIVOS = ["desistente", "cancelado"];
const mensagem = (e: unknown) => (e instanceof Error ? e.message : JSON.stringify(e));

/** Auditoria feita pelo servidor (o gatilho do banco não sabe quem é o usuário quando o servidor usa a chave de serviço). */
async function auditar(supabase: SupabaseClient, a: { actor: string | null; action: string; entity: string; entityId: string; groupId: string | null; details: unknown }) {
  const { error } = await supabase.from("consortium_audit_logs").insert({
    actor: a.actor, action: a.action, entity: a.entity, entity_id: a.entityId, group_id: a.groupId, details: a.details,
  });
  if (error) console.error("[consorcio] auditoria falhou:", error);
}

// ------------------------------------------------------------------------------------------------ parcelas da cota

/** Cria as parcelas de uma cota (só se ainda não tiver nenhuma). Idempotente: chamar de novo não duplica. */
export async function gerarParcelasDaCota(deps: Pick<Deps, "supabase">, memberId: string): Promise<{ criadas: number }> {
  const { supabase } = deps;
  const { data: m, error } = await supabase
    .from("consortium_members")
    .select("id, status, joined_at, consortium_groups(product_amount, admin_fee_pct, installments_count, start_date, due_day)")
    .eq("id", memberId)
    .maybeSingle();
  if (error) throw error;
  if (!m) throw new Error("Cota não encontrada.");
  if (INATIVOS.includes((m as Linha)["status"])) throw new Error("Esta cota desistiu ou foi cancelada: não recebe parcelas.");

  const { data: existentes, error: eEx } = await supabase.from("consortium_installments").select("id").eq("member_id", memberId).limit(1);
  if (eEx) throw eEx;
  if (existentes && existentes.length > 0) return { criadas: 0 };

  const g = (m as Linha)["consortium_groups"] as Linha;
  const parcelas = montarParcelas({
    productAmount: Number(g["product_amount"]),
    feePct: Number(g["admin_fee_pct"]),
    parcelas: Number(g["installments_count"]),
    startDate: String(g["start_date"]),
    dueDay: Number(g["due_day"]),
    joinedAt: String((m as Linha)["joined_at"]),
  });
  const { error: eIns } = await supabase
    .from("consortium_installments")
    .insert(parcelas.map((p) => ({ member_id: memberId, number: p.number, due_date: p.due_date, amount: p.amount })));
  if (eIns) {
    // 23505 = outra chamada criou ao mesmo tempo: não é erro.
    if ((eIns as { code?: string }).code === "23505") return { criadas: 0 };
    throw eIns;
  }
  return { criadas: parcelas.length };
}

// ------------------------------------------------------------------------------------------------ cobrança no Asaas

function pagadorDe(m: Linha) {
  const p: Linha | null = m["guardians"] ?? m["students"] ?? null;
  if (!p?.["full_name"] || !p?.["cpf"]) return null;
  return {
    nome: String(p["full_name"]),
    cpf: String(p["cpf"]).replace(/\D/g, ""),
    email: (p["email"] as string | null) || undefined,
    telefone: p["phone"] ? String(p["phone"]).replace(/\D/g, "") : undefined,
  };
}

const COLUNAS_PARCELA =
  "id, number, due_date, amount, status, asaas_payment_id, member_id, " +
  "consortium_members(id, status, group_id, quota_number, students(full_name, cpf, email, phone), guardians:payer_guardian_id(full_name, cpf, email, phone), " +
  "consortium_groups(code, status, installments_count))";

/** Cria a cobrança PIX de uma parcela no Asaas e grava o vínculo. Devolve `ja_cobrada` se já tinha. */
export async function cobrarParcela(deps: Deps, installmentId: string, hoje: string): Promise<"criada" | "ja_cobrada"> {
  const { supabase } = deps;
  const { data: p, error } = await supabase.from("consortium_installments").select(COLUNAS_PARCELA).eq("id", installmentId).maybeSingle();
  if (error) throw error;
  if (!p) throw new Error("Parcela não encontrada.");
  return emitirCobranca(deps, p as unknown as Linha, hoje);
}

/** Cria a cobrança de uma parcela já carregada (usado direto pelo agendador, sem reler a parcela). */
async function emitirCobranca(deps: Deps, parcela: Linha, hoje: string): Promise<"criada" | "ja_cobrada"> {
  const { supabase, asaas } = deps;
  const installmentId = String(parcela["id"]);
  if (parcela["asaas_payment_id"]) return "ja_cobrada";
  if (parcela["status"] === "pago") throw new Error("Esta parcela já foi paga.");
  if (parcela["status"] === "cancelado") throw new Error("Esta parcela foi cancelada.");
  if ((parcela["due_date"] as string) < hoje) {
    throw new Error("O vencimento já passou: receba pela baixa manual.");
  }
  const membro = parcela["consortium_members"] as Linha;
  if (INATIVOS.includes(membro["status"])) throw new Error("Esta cota desistiu ou foi cancelada.");
  const pagador = pagadorDe(membro);
  if (!pagador) throw new Error("O pagador não tem CPF ou nome cadastrado.");

  const grupo = membro["consortium_groups"] as Linha;
  const cliente = await asaas.getOrCreateCustomer({
    name: pagador.nome, cpfCnpj: pagador.cpf, email: pagador.email, mobilePhone: pagador.telefone,
  });
  const pagamento = await asaas.createPayment({
    customer: cliente.id,
    billingType: "PIX",
    value: Number(parcela["amount"]),
    dueDate: String(parcela["due_date"]),
    description: `Clube do Kimono ${grupo["code"]} - cota ${membro["quota_number"]} - parcela ${parcela["number"]}/${grupo["installments_count"]}`,
    externalReference: referenciaAsaas(String(parcela["id"])),
    ...((await deps.camposAtraso?.()) ?? {}),
  });

  const { data: gravada, error: eUp } = await supabase
    .from("consortium_installments")
    .update({
      asaas_payment_id: pagamento.id,
      invoice_url: pagamento.invoiceUrl ?? null,
      pix_copy_paste: pagamento.pixCopyPaste ?? null,
    })
    .eq("id", installmentId)
    .is("asaas_payment_id", null)
    .select("id");
  if (eUp || !gravada || (gravada as unknown[]).length === 0) {
    // Não deixa cobrança órfã no Asaas: o aluno poderia pagar algo que o sistema não conhece.
    await asaas.deletePayment(pagamento.id).catch((e) => console.error("[consorcio] desfazer cobrança falhou:", e));
    if (eUp) throw eUp;
    return "ja_cobrada";
  }
  return "criada";
}

export interface ResumoCobranca {
  criadas: number;
  puladas: number;
  falhas: string[];
}

/**
 * Passo do agendador (a cada 15 min): cria a cobrança das parcelas que vencem nos próximos `antecedencia` dias, só de
 * cotas ativas de grupos ativos. Falha de uma parcela nunca para as outras.
 */
export async function cobrarParcelasDevidas(
  deps: Deps,
  opts: { hoje: string; antecedencia?: number; limite?: number },
): Promise<ResumoCobranca> {
  const { supabase } = deps;
  const antecedencia = opts.antecedencia ?? 10;
  const resumo: ResumoCobranca = { criadas: 0, puladas: 0, falhas: [] };
  const { data, error } = await supabase
    .from("consortium_installments")
    .select(COLUNAS_PARCELA)
    .in("status", ["pendente", "vencido"])
    .is("asaas_payment_id", null)
    .gte("due_date", opts.hoje)
    .order("due_date", { ascending: true })
    .limit(opts.limite ?? 200);
  if (error) throw error;

  for (const p of (data ?? []) as unknown as Linha[]) {
    const membro = p["consortium_members"] as Linha | null;
    const grupo = membro?.["consortium_groups"] as Linha | undefined;
    if (!membro || INATIVOS.includes(membro["status"]) || grupo?.["status"] !== "ativo") { resumo.puladas++; continue; }
    if (!deveCobrarAgora(String(p["due_date"]), opts.hoje, antecedencia)) { resumo.puladas++; continue; }
    try {
      const r = await emitirCobranca(deps, p, opts.hoje);
      if (r === "criada") resumo.criadas++; else resumo.puladas++;
    } catch (e) {
      console.error("[consorcio] cobrança falhou", p["id"], e);
      resumo.falhas.push(`${p["id"]}: ${mensagem(e).slice(0, 120)}`);
    }
  }
  return resumo;
}

/** Rede de segurança do webhook: parcela pendente cujo vencimento passou vira "vencida". Devolve quantas mudaram. */
export async function marcarVencidas(deps: Pick<Deps, "supabase">, hoje: string): Promise<number> {
  const { data, error } = await deps.supabase
    .from("consortium_installments")
    .update({ status: "vencido" })
    .eq("status", "pendente")
    .lt("due_date", hoje)
    .select("id");
  if (error) throw error;
  return (data as unknown[] | null)?.length ?? 0;
}

// ------------------------------------------------------------------------------------------------ recebimentos

/**
 * Marca a parcela como paga e lança o pagamento, UMA vez: se já estava paga (webhook repetido) não lança de novo.
 * Se foi a última parcela aberta, a cota fica quitada.
 */
async function registrarRecebimento(
  supabase: SupabaseClient,
  i: { installmentId: string; memberId: string; valor: number; pagoEm: string; forma: string; origem: "asaas" | "manual"; recebidoPor?: string | null; nota?: string | null },
): Promise<"registrado" | "ja_pago" | "em_parcela_cancelada"> {
  const { data: atualizada, error } = await supabase
    .from("consortium_installments")
    .update({ status: "pago", paid_at: i.pagoEm, paid_amount: i.valor })
    .eq("id", i.installmentId)
    .neq("status", "pago")
    .neq("status", "cancelado")
    .select("id");
  if (error) throw error;
  if (!atualizada || (atualizada as unknown[]).length === 0) {
    const { data: atual, error: eAtual } = await supabase.from("consortium_installments").select("status").eq("id", i.installmentId).maybeSingle();
    if (eAtual) throw eAtual;
    if ((atual as Linha | null)?.["status"] !== "cancelado") return "ja_pago";
    // Dinheiro que chegou numa parcela já cancelada (ex.: pagou durante a desistência): nunca some do sistema.
    // O lançamento entra (uma vez por cobrança/origem) e fica na auditoria para a administração devolver ou acertar.
    const { data: jaLancado } = await supabase.from("consortium_payments").select("id").eq("installment_id", i.installmentId).eq("source", i.origem).limit(1);
    if (jaLancado && jaLancado.length > 0) return "ja_pago";
    const { error: eL } = await supabase.from("consortium_payments").insert({
      installment_id: i.installmentId, amount: i.valor, method: i.forma, source: i.origem, paid_at: i.pagoEm,
      received_by: i.recebidoPor ?? null, note: "Recebido em parcela já cancelada: conferir devolução.",
    });
    if (eL) throw eL;
    await auditar(supabase, {
      actor: i.recebidoPor ?? null, action: "recebido_em_parcela_cancelada", entity: "consortium_installments",
      entityId: i.installmentId, groupId: null, details: { valor: i.valor, forma: i.forma, origem: i.origem },
    });
    console.error("[consorcio] pagamento recebido em parcela cancelada:", i.installmentId, i.valor);
    return "em_parcela_cancelada";
  }

  const { error: eLanc } = await supabase.from("consortium_payments").insert({
    installment_id: i.installmentId,
    amount: i.valor,
    method: i.forma,
    source: i.origem,
    paid_at: i.pagoEm,
    received_by: i.recebidoPor ?? null,
    note: i.nota ?? null,
  });
  if (eLanc) throw eLanc;

  const { data: abertas } = await supabase
    .from("consortium_installments")
    .select("id")
    .eq("member_id", i.memberId)
    .in("status", ["pendente", "vencido"])
    .limit(1);
  if (abertas && abertas.length === 0) {
    await supabase.from("consortium_members").update({ status: "quitado" }).eq("id", i.memberId).eq("status", "ativo");
  }
  return "registrado";
}

async function parcelaPorCobranca(supabase: SupabaseClient, asaasPaymentId: string): Promise<Linha | null> {
  const { data, error } = await supabase
    .from("consortium_installments")
    .select("id, member_id, amount, status")
    .eq("asaas_payment_id", asaasPaymentId)
    .maybeSingle();
  if (error) throw error;
  return (data as Linha | null) ?? null;
}

/**
 * Evento do webhook do Asaas que diz respeito ao consórcio. Devolve `true` se a cobrança é do consórcio (e já foi tratada),
 * `false` se não é: aí o webhook segue o caminho das mensalidades, sem nenhuma mudança.
 */
export async function tratarEventoDoAsaas(
  supabase: SupabaseClient,
  evento: string,
  pagamento: Linha | null | undefined,
): Promise<boolean> {
  if (!pagamento?.["id"]) return false;
  const parcela = await parcelaPorCobranca(supabase, String(pagamento["id"]));
  if (!parcela) {
    if (ehReferenciaConsorcio(pagamento["externalReference"])) {
      console.warn("[consorcio] cobrança do consórcio sem parcela local:", pagamento["id"]);
      return true; // é do consórcio: nunca deixa cair no fluxo das mensalidades
    }
    return false;
  }

  switch (evento) {
    case "PAYMENT_RECEIVED":
    case "PAYMENT_CONFIRMED":
      await registrarRecebimento(supabase, {
        installmentId: String(parcela["id"]),
        memberId: String(parcela["member_id"]),
        valor: Number(pagamento["value"] ?? parcela["amount"]),
        pagoEm: horaDoPagamento(pagamento),
        forma: formaDoAsaas(pagamento["billingType"] as string | undefined),
        origem: "asaas",
      });
      break;
    case "PAYMENT_OVERDUE":
      await supabase.from("consortium_installments").update({ status: "vencido" }).eq("id", parcela["id"]).eq("status", "pendente");
      break;
    case "PAYMENT_DELETED":
    case "PAYMENT_REFUNDED":
      if (parcela["status"] === "pago") {
        // Estorno de parcela paga: o lançamento é definitivo, então só alerta para a administração acertar.
        await auditar(supabase, {
          actor: null, action: evento === "PAYMENT_REFUNDED" ? "estorno_de_parcela_paga" : "cobranca_apagada_de_parcela_paga",
          entity: "consortium_installments", entityId: String(parcela["id"]), groupId: null, details: { asaas: pagamento["id"] },
        });
        break;
      }
      // Cobrança apagada no Asaas NÃO cancela a parcela (ela continua devida): só desfaz o vínculo para cobrar de novo.
      // Quem cancela parcela é a desistência, que faz isso antes de apagar as cobranças.
      await supabase
        .from("consortium_installments")
        .update({ asaas_payment_id: null, invoice_url: null, pix_copy_paste: null })
        .eq("id", parcela["id"])
        .eq("asaas_payment_id", String(pagamento["id"]))
        .in("status", ["pendente", "vencido"]);
      break;
  }
  return true;
}

/**
 * Hora do pagamento para a regra do sorteio ("pago até a hora do sorteio"): o aviso do Asaas pode chegar horas depois
 * (atraso ou reenvio). Se o Asaas informa um dia de pagamento ANTERIOR a hoje, vale esse dia (meio-dia de Brasília);
 * no mesmo dia, vale a hora em que o aviso chegou.
 */
export function horaDoPagamento(pagamento: Linha | null | undefined, agora: Date = new Date()): string {
  const dia = [pagamento?.["clientPaymentDate"], pagamento?.["paymentDate"], pagamento?.["confirmedDate"]]
    .find((v) => typeof v === "string" && /^\d{4}-\d{2}-\d{2}/.test(v)) as string | undefined;
  const hoje = agora.toLocaleDateString("sv-SE", { timeZone: "America/Sao_Paulo" });
  return dia && dia.slice(0, 10) < hoje ? `${dia.slice(0, 10)}T12:00:00-03:00` : agora.toISOString();
}

export const FORMAS_BAIXA_CONSORCIO = ["pix", "dinheiro", "debito", "transferencia", "cartao", "boleto"] as const;
export type FormaBaixaConsorcio = (typeof FORMAS_BAIXA_CONSORCIO)[number];

/** Baixa manual (pagou fora do Asaas). Se havia cobrança no Asaas, ela também é baixada para parar de cobrar. */
export async function baixarParcelaManual(
  deps: Deps,
  e: { installmentId: string; forma: FormaBaixaConsorcio; pagoEm: string; usuarioId: string; nota?: string | null },
): Promise<{ jaPaga: boolean }> {
  const { supabase, asaas } = deps;
  const { data: p, error } = await supabase
    .from("consortium_installments")
    .select("id, member_id, amount, status, asaas_payment_id, consortium_members(group_id)")
    .eq("id", e.installmentId)
    .maybeSingle();
  if (error) throw error;
  if (!p) throw new Error("Parcela não encontrada.");
  const parcela = p as unknown as Linha;
  if (parcela["status"] === "pago") throw new Error("Esta parcela já foi recebida.");
  if (parcela["status"] === "cancelado") throw new Error("Não é possível receber uma parcela cancelada.");

  if (parcela["asaas_payment_id"]) {
    try {
      await asaas.receiveInCash(String(parcela["asaas_payment_id"]), {
        paymentDate: e.pagoEm, value: Number(parcela["amount"]), notifyCustomer: false,
      });
    } catch (err) {
      throw new Error(`Falha ao encerrar a cobrança: ${mensagem(err)}`);
    }
  }
  const r = await registrarRecebimento(supabase, {
    installmentId: String(parcela["id"]),
    memberId: String(parcela["member_id"]),
    valor: Number(parcela["amount"]),
    pagoEm: `${e.pagoEm}T12:00:00-03:00`,
    forma: e.forma,
    origem: "manual",
    recebidoPor: e.usuarioId,
    nota: e.nota ?? null,
  });
  await auditar(supabase, {
    actor: e.usuarioId, action: "baixa_manual", entity: "consortium_installments", entityId: String(parcela["id"]),
    groupId: ((parcela["consortium_members"] as Linha | null)?.["group_id"] as string | undefined) ?? null,
    details: { forma: e.forma, pago_em: e.pagoEm, nota: e.nota ?? null },
  });
  return { jaPaga: r === "ja_pago" };
}

// ------------------------------------------------------------------------------------------------ desistência

export interface ResultadoDesistenciaCota {
  semCusto: boolean;
  pago: number;
  retido: number;
  devolver: number;
  parcelasCanceladas: number;
}

const ja404 = (e: unknown) => /404|not.?found/i.test(mensagem(e));

/**
 * Desistência de uma cota: cancela as parcelas em aberto (e as cobranças no Asaas), calcula o que se retém e o que se
 * devolve (regra do grupo) e registra tudo. Outros participantes nunca mudam. Refazer é seguro: cada passo pula o que já foi feito.
 */
export async function desistirDaCota(
  deps: Deps,
  e: { memberId: string; hoje: string; usuarioId: string; nota?: string | null },
): Promise<ResultadoDesistenciaCota> {
  const { supabase, asaas } = deps;
  const { data: m, error } = await supabase
    .from("consortium_members")
    .select("id, group_id, status, joined_at, consortium_groups(cancel_free_days, cancel_retention_pct)")
    .eq("id", e.memberId)
    .maybeSingle();
  if (error) throw error;
  if (!m) throw new Error("Cota não encontrada.");
  const membro = m as unknown as Linha;

  const { data: jaRegistrada } = await supabase.from("consortium_withdrawals").select("id").eq("member_id", e.memberId).maybeSingle();
  if (membro["status"] === "cancelado" || (membro["status"] === "desistente" && !jaRegistrada)) {
    throw new Error("Esta cota já está encerrada.");
  }

  // Cota já contemplada recebeu (ou vai receber) o kimono: não desiste com devolução, continua devendo o saldo.
  const { data: entrega, error: eE } = await supabase.from("consortium_deliveries").select("status").eq("member_id", e.memberId).maybeSingle();
  if (eE) throw eE;
  if (entrega && (entrega as Linha)["status"] !== "aguardando_contemplacao") {
    throw new Error("Esta cota já foi contemplada: não pode desistir com devolução. Ela continua devendo as parcelas que faltam.");
  }

  const { data: parcelas, error: eP } = await supabase
    .from("consortium_installments")
    .select("id, status, amount, paid_amount, asaas_payment_id")
    .eq("member_id", e.memberId);
  if (eP) throw eP;
  const lista = (parcelas ?? []) as unknown as Linha[];
  const g = membro["consortium_groups"] as Linha;

  // 1) Encerra as cobranças no Asaas. Se alguma falhar, para ANTES de mudar o banco (nada fica pela metade).
  const abertas = lista.filter((p) => p["status"] === "pendente" || p["status"] === "vencido");
  for (const p of abertas) {
    if (!p["asaas_payment_id"]) continue;
    try {
      await asaas.deletePayment(String(p["asaas_payment_id"]));
    } catch (err) {
      if (!ja404(err)) throw new Error(`Não foi possível cancelar a cobrança da parcela: ${mensagem(err)}`);
    }
  }

  // 2) Cancela as parcelas em aberto.
  if (abertas.length) {
    const { error: eC } = await supabase
      .from("consortium_installments")
      .update({ status: "cancelado" })
      .eq("member_id", e.memberId)
      .in("status", ["pendente", "vencido"]);
    if (eC) throw eC;
  }

  // O total pago sai dos LANÇAMENTOS, lidos depois de cancelar: pega também um PIX pago no meio da desistência.
  const ids = lista.map((p) => String(p["id"]));
  const { data: lancs, error: eLanc } = ids.length
    ? await supabase.from("consortium_payments").select("amount").in("installment_id", ids)
    : { data: [], error: null };
  if (eLanc) throw eLanc;
  const pagoC = ((lancs ?? []) as Linha[]).reduce((t, l) => t + Math.round(Number(l["amount"]) * 100), 0);
  const calculo = calcularDesistencia({
    pago: pagoC / 100,
    adesao: String(membro["joined_at"]),
    hoje: e.hoje,
    diasSemCusto: Number(g["cancel_free_days"]),
    retencaoPct: Number(g["cancel_retention_pct"]),
  });

  // 3) Registro da desistência (uma por cota) com a conta do que fica e do que volta.
  if (!jaRegistrada) {
    const { error: eW } = await supabase.from("consortium_withdrawals").insert({
      member_id: e.memberId,
      group_id: membro["group_id"],
      joined_at: membro["joined_at"],
      paid_total: calculo.pago,
      free_period: calculo.semCusto,
      retained: calculo.retido,
      refund_due: calculo.devolver,
      refund_status: calculo.devolver > 0 ? "pendente" : "dispensado",
      note: e.nota ?? null,
      created_by: e.usuarioId,
    });
    if (eW) throw eW;
  }

  // 4) A cota sai do grupo (a vaga fica livre).
  const { error: eM } = await supabase.from("consortium_members").update({ status: "desistente" }).eq("id", e.memberId);
  if (eM) throw eM;

  await auditar(supabase, {
    actor: e.usuarioId, action: "desistencia", entity: "consortium_members", entityId: e.memberId,
    groupId: String(membro["group_id"]),
    details: { ...calculo, parcelas_canceladas: abertas.length, nota: e.nota ?? null },
  });
  return { ...calculo, parcelasCanceladas: abertas.length };
}

/** Registra que a devolução da desistência foi feita (ou dispensada). */
export async function registrarDevolucao(
  deps: Pick<Deps, "supabase">,
  e: { withdrawalId: string; status: "devolvido" | "dispensado"; usuarioId: string; nota?: string | null },
): Promise<void> {
  const { supabase } = deps;
  const { data, error } = await supabase
    .from("consortium_withdrawals")
    .update({ refund_status: e.status, refunded_at: new Date().toISOString(), refunded_by: e.usuarioId, ...(e.nota ? { note: e.nota } : {}) })
    .eq("id", e.withdrawalId)
    .eq("refund_status", "pendente")
    .select("id, group_id");
  if (error) throw error;
  if (!data || (data as unknown[]).length === 0) throw new Error("Esta devolução já foi registrada.");
}
