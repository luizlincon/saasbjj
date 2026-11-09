import { calcularGrupo, descricaoDoGrupo, validarSelecao, type CobrancaParaAgrupar } from "@/lib/pagamento-agrupado";
import type { RegraAtraso } from "@/lib/atraso";
import { somaDiasISO } from "@/lib/pagamento-agrupado-datas";

/**
 * Pagamento agrupado (um PIX para várias cobranças do mesmo pagador). Duas regras de segurança financeira:
 *  1. o servidor repete as conferências (a tela só ajuda): dono, em aberto, PIX, mesmo CPF pagador, valor recalculado aqui;
 *  2. uma cobrança só pode estar em UM grupo aberto; se alguém paga uma cobrança sozinha, o grupo que a continha é cancelado
 *     (o valor do PIX único deixaria de bater); se o PIX único é pago, os PIX individuais são cancelados no Asaas.
 */

type Linha = Record<string, any>;

export interface AsaasGrupo {
  getOrCreateCustomer(d: { name: string; cpfCnpj: string; email?: string | undefined; mobilePhone?: string | undefined }): Promise<{ id: string }>;
  createPayment(d: Linha): Promise<{ id: string; invoiceUrl?: string | null; pixQrCode?: string | null; pixCopyPaste?: string | null }>;
  deletePayment(id: string): Promise<unknown>;
}

export interface ResultadoGrupo {
  grupoId: string;
  valorTotal: number;
  venceEm: string;
  pixCopyPaste: string | null;
  pixQrCode: string | null;
  invoiceUrl: string | null;
  itens: Array<{ chargeId: string; valor: number; acrescimo: number }>;
}

const COLUNAS_COBRANCA =
  "id, amount, due_date, status, product_id, payment_method, student_id, asaas_payment_id, " +
  "students(full_name, cpf, email, phone), " +
  "enrollments(pix_automatic_status, pix_automatic_authorization_id, guardians:payer_guardian_id(full_name, cpf, email, phone))";

function pagadorDe(c: Linha): { nome: string; cpf: string; email: string | undefined; telefone: string | undefined } | null {
  const p: Linha | null = c["enrollments"]?.["guardians"] ?? c["students"] ?? null;
  if (!p?.["cpf"]) return null;
  return { nome: String(p["full_name"] ?? ""), cpf: String(p["cpf"]).replace(/\D/g, ""), email: p["email"] || undefined, telefone: p["phone"] ? String(p["phone"]).replace(/\D/g, "") : undefined };
}

/** Cancela o grupo: tira o PIX único do ar no Asaas (se ainda existe) e libera as cobranças. */
export async function cancelarGrupo(admin: any, asaas: Pick<AsaasGrupo, "deletePayment">, grupoId: string, motivo?: string): Promise<void> {
  const { data: g } = await admin.from("pagamentos_agrupados").select("id, status, asaas_payment_id").eq("id", grupoId).maybeSingle();
  if (!g || g.status !== "aberto") return;
  // Primeiro marca (libera as cobranças); depois tira do Asaas: se o Asaas falhar, o PIX único ainda pode ser pago e o webhook trata.
  await admin.from("pagamentos_agrupados").update({ status: "cancelado", ...(motivo ? { observacao: motivo } : {}) }).eq("id", grupoId);
  if (g.asaas_payment_id) await asaas.deletePayment(String(g.asaas_payment_id)).catch((e) => console.error("[agrupado] não consegui cancelar o PIX único no Asaas:", g.asaas_payment_id, e));
}

/** Uma cobrança foi paga sozinha: os grupos abertos que a continham deixam de valer. */
export async function cancelarGruposAbertosDaCobranca(admin: any, asaas: Pick<AsaasGrupo, "deletePayment">, chargeId: string, exceto?: string): Promise<number> {
  const { data: itens } = await admin.from("pagamentos_agrupados_itens").select("grupo_id").eq("charge_id", chargeId).eq("ativo", true);
  const ids = [...new Set(((itens ?? []) as Linha[]).map((i) => String(i["grupo_id"])))].filter((id) => id !== exceto);
  for (const id of ids) await cancelarGrupo(admin, asaas, id, "Uma das cobranças foi paga separadamente.");
  return ids.length;
}

export interface DepsCriarGrupo {
  /** Cliente com a sessão da pessoa: a leitura das cobranças passa pela regra de acesso (só as dela). */
  doUsuario: any;
  admin: any;
  asaas: AsaasGrupo;
  userId: string;
  chargeIds: string[];
  /** Hoje em Brasília, `AAAA-MM-DD`. */
  hoje: string;
  regra: RegraAtraso;
}

export class ErroAgrupado extends Error {}

export async function criarPagamentoAgrupado(d: DepsCriarGrupo): Promise<ResultadoGrupo> {
  const ids = [...new Set(d.chargeIds)];
  if (ids.length !== d.chargeIds.length) throw new ErroAgrupado("Há cobranças repetidas na seleção.");

  // 1) Só as cobranças que a pessoa pode ver (regra de acesso do banco): dela e dos dependentes dela.
  const { data, error } = await d.doUsuario.from("charges").select(COLUNAS_COBRANCA).in("id", ids);
  if (error) throw error;
  const cobrancas = (data ?? []) as Linha[];
  if (cobrancas.length !== ids.length) throw new ErroAgrupado("Alguma cobrança não foi encontrada.");

  const paraValidar: CobrancaParaAgrupar[] = cobrancas.map((c) => ({
    id: String(c["id"]),
    amount: c["amount"],
    due_date: String(c["due_date"]),
    status: String(c["status"]),
    product_id: c["product_id"] ?? null,
    payment_method: c["payment_method"] ?? "pix",
    pixAutomaticoAtivo: c["enrollments"]?.["pix_automatic_status"] === "ativa",
    pagadorCpf: pagadorDe(c)?.cpf ?? null,
  }));
  const v = validarSelecao(paraValidar);
  if (!v.ok) throw new ErroAgrupado(v.mensagem);

  // 2) Valor calculado AQUI (nunca o que a tela mandou): cada cobrança com multa e juros se já venceu.
  const { itens, total } = calcularGrupo(paraValidar, d.hoje, d.regra);

  // 3) Cobrança que já está em outro grupo aberto: o grupo antigo é cancelado (o novo substitui).
  const { data: emGrupo } = await d.admin.from("pagamentos_agrupados_itens").select("grupo_id").in("charge_id", ids).eq("ativo", true);
  for (const gid of new Set(((emGrupo ?? []) as Linha[]).map((i) => String(i["grupo_id"])))) await cancelarGrupo(d.admin, d.asaas, gid, "Substituído por um novo pagamento agrupado.");

  // 4) PIX único no Asaas, no nome do pagador (o mesmo cliente das cobranças).
  const pagador = pagadorDe(cobrancas[0]!)!;
  const cliente = await d.asaas.getOrCreateCustomer({ name: pagador.nome, cpfCnpj: pagador.cpf, email: pagador.email, mobilePhone: pagador.telefone });
  const grupoId = crypto.randomUUID();
  const venceEm = somaDiasISO(d.hoje, 1); // vale até amanhã; depois disso o grupo é refeito
  const pagamento = await d.asaas.createPayment({
    customer: cliente.id,
    billingType: "PIX",
    value: total,
    dueDate: venceEm,
    description: descricaoDoGrupo(cobrancas.map((c) => String(c["students"]?.["full_name"] ?? ""))),
    externalReference: `grupo:${grupoId}`,
  });

  // 5) Grava. Se falhar, não deixa um PIX solto no Asaas.
  const { error: eG } = await d.admin.from("pagamentos_agrupados").insert({
    id: grupoId,
    created_by: d.userId,
    asaas_payment_id: pagamento.id,
    valor_total: total,
    status: "aberto",
    pix_copy_paste: pagamento.pixCopyPaste ?? null,
    pix_qr_code: pagamento.pixQrCode ?? null,
    invoice_url: pagamento.invoiceUrl ?? null,
    vence_em: venceEm,
  });
  if (eG) {
    await d.asaas.deletePayment(pagamento.id).catch(() => undefined);
    throw eG;
  }
  const { error: eI } = await d.admin.from("pagamentos_agrupados_itens").insert(itens.map((i) => ({ grupo_id: grupoId, charge_id: i.id, valor: i.valor })));
  if (eI) {
    await d.admin.from("pagamentos_agrupados").update({ status: "cancelado", observacao: "Falha ao gravar os itens." }).eq("id", grupoId);
    await d.asaas.deletePayment(pagamento.id).catch(() => undefined);
    throw eI;
  }

  return {
    grupoId,
    valorTotal: total,
    venceEm,
    pixCopyPaste: pagamento.pixCopyPaste ?? null,
    pixQrCode: pagamento.pixQrCode ?? null,
    invoiceUrl: pagamento.invoiceUrl ?? null,
    itens: itens.map((i) => ({ chargeId: i.id, valor: i.valor, acrescimo: i.acrescimo })),
  };
}

export interface DepsEventoGrupo {
  admin: any;
  asaas: Pick<AsaasGrupo, "deletePayment">;
  /** Dá baixa de uma cobrança (mesma rotina do pagamento comum: ativa matrícula, aluno e boas-vindas). */
  ativar: (chargeId: string, opcoes: { grupoId: string }) => Promise<unknown>;
}

/** Devolve `true` se o pagamento do Asaas era de um grupo (e então NÃO segue o caminho das cobranças comuns). */
export async function tratarEventoDoGrupo(deps: DepsEventoGrupo, evento: string, pagamento: Linha | null | undefined): Promise<boolean> {
  if (!pagamento?.["id"]) return false;
  const { admin } = deps;
  const ehGrupo = typeof pagamento["externalReference"] === "string" && pagamento["externalReference"].startsWith("grupo:");
  const { data: g } = await admin.from("pagamentos_agrupados").select("id, status, asaas_payment_id").eq("asaas_payment_id", pagamento["id"]).maybeSingle();
  if (!g) return ehGrupo; // referência de grupo sem registro: não é cobrança comum, ignora

  if (evento === "PAYMENT_RECEIVED" || evento === "PAYMENT_CONFIRMED") {
    if (g.status === "pago") return true; // reenvio do Asaas
    const { data: itens } = await admin.from("pagamentos_agrupados_itens").select("charge_id, valor").eq("grupo_id", g.id);
    const duplicadas: string[] = [];
    for (const item of (itens ?? []) as Linha[]) {
      const { data: c } = await admin.from("charges").select("id, status, asaas_payment_id").eq("id", item["charge_id"]).maybeSingle();
      if (!c) continue;
      if (c.status === "pago") {
        duplicadas.push(String(c.id)); // já tinha sido paga sozinha: este pedaço do PIX único foi pago a mais
        continue;
      }
      await deps.ativar(String(c.id), { grupoId: String(g.id) });
      await admin
        .from("charges")
        .update({ payment_method: "pix", paid_amount: item["valor"], payment_log: { via: "pagamento_agrupado", grupo_id: g.id, asaas_payment_id: pagamento["id"] } })
        .eq("id", c.id);
      // O PIX individual não pode mais ser pago: tira do ar.
      if (c.asaas_payment_id) await deps.asaas.deletePayment(String(c.asaas_payment_id)).catch((e) => console.error("[agrupado] PIX individual não cancelado:", c.asaas_payment_id, e));
    }
    await admin
      .from("pagamentos_agrupados")
      .update({
        status: "pago",
        paid_at: new Date().toISOString(),
        ...(duplicadas.length ? { observacao: `Pago a mais: ${duplicadas.length} cobrança(s) já estavam pagas. Conferir e estornar o excedente.` } : {}),
      })
      .eq("id", g.id);
    return true;
  }

  if (evento === "PAYMENT_OVERDUE" || evento === "PAYMENT_DELETED") {
    if (g.status === "aberto") await admin.from("pagamentos_agrupados").update({ status: "cancelado", observacao: evento === "PAYMENT_OVERDUE" ? "O PIX único venceu sem pagamento." : "O PIX único foi cancelado." }).eq("id", g.id);
    return true;
  }
  return true; // estornos etc.: não mexe nas cobranças sozinho (confere a equipe)
}
