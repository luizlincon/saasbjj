// Forma de pagamento da matrícula: o pagador (ou a administração) troca entre PIX e cartão recorrente quando quiser.
// Só servidor. Toda função confere QUEM está pedindo; quem não é o pagador recebe "não encontrada" (nada de pista de que existe).
import type { AsaasClient } from "@/lib/payments/asaas.server";
import type { CartaoPronto } from "@/lib/cartao";
import { formatarMotivo, motivoDoAsaas } from "@/lib/payments/motivo-recusa";
import { marcarCartao, salvarCartao } from "./cartao.server";
import { brtParts } from "@/lib/brt";
import { PREFIXO_TAXA_MATRICULA } from "@/lib/billing";
import { proximoVencimento } from "@/lib/mensalidades";
import { limiteMinimoSugerido, MARCA_QR_PIX_AUTOMATICO, novoContrato } from "@/lib/pix-automatico";

type Admin = any;

export class FormaPagamentoError extends Error {}
const NAO_ENCONTRADA = "Matrícula não encontrada.";

interface Pagador {
  full_name: string;
  cpf: string | null;
  email: string | null;
  phone: string | null;
  user_id: string | null;
}

interface MatriculaCarregada {
  id: string;
  status: string;
  payment_method: string | null;
  cartao_id: string | null;
  pix_automatic_authorization_id: string | null;
  payer_guardian_id: string | null;
  monthly_amount: number;
  due_day: number;
  pagador: Pagador | null;
  cartao: { id: string; token: string; status: string; remote_ip: string | null } | null;
}

async function ehAdmin(admin: Admin, userId: string): Promise<boolean> {
  const { data } = await admin.from("user_roles").select("role").eq("user_id", userId).in("role", ["admin", "admin_master"]).limit(1).maybeSingle();
  return !!data;
}

/** Carrega a matrícula e confere que `userId` é o pagador dela (ou administração). */
async function carregarDoPagador(admin: Admin, userId: string, matriculaId: string): Promise<MatriculaCarregada> {
  const { data: m } = await admin
    .from("enrollments")
    .select(
      "id, status, payment_method, cartao_id, pix_automatic_authorization_id, payer_guardian_id, monthly_amount, due_day, students(full_name, cpf, email, phone, user_id), guardians:payer_guardian_id(full_name, cpf, email, phone, user_id), cartoes_salvos:cartao_id(id, token, status, remote_ip)",
    )
    .eq("id", matriculaId)
    .maybeSingle();
  if (!m) throw new FormaPagamentoError(NAO_ENCONTRADA);
  const pagador = (m.guardians ?? m.students ?? null) as Pagador | null;
  const ehPagador = !!pagador?.user_id && pagador.user_id === userId;
  if (!ehPagador && !(await ehAdmin(admin, userId))) throw new FormaPagamentoError(NAO_ENCONTRADA);
  return {
    id: m.id,
    status: m.status,
    payment_method: m.payment_method,
    cartao_id: m.cartao_id,
    pix_automatic_authorization_id: m.pix_automatic_authorization_id,
    payer_guardian_id: m.payer_guardian_id,
    monthly_amount: Number(m.monthly_amount),
    due_day: Number(m.due_day),
    pagador,
    cartao: m.cartoes_salvos ?? null,
  };
}

const ABERTAS = ["pendente", "vencido"];

async function cobrancasEmAberto(admin: Admin, matriculaId: string) {
  const { data } = await admin
    .from("charges")
    .select("id, amount, due_date, status, description, notes, product_id, asaas_payment_id, payment_method, pix_qr_code")
    .eq("enrollment_id", matriculaId)
    .in("status", ABERTAS);
  return (data ?? []) as CobrancaAberta[];
}

type CobrancaAberta = {
  id: string;
  amount: number;
  due_date: string;
  status?: string;
  description?: string | null;
  notes?: string | null;
  product_id?: string | null;
  asaas_payment_id: string | null;
  payment_method: string | null;
  pix_qr_code: string | null;
};

const hojeBRT = () => brtParts(new Date()).todayISO;

function somarDias(iso: string, dias: number): string {
  const d = new Date(`${iso}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + dias);
  return d.toISOString().slice(0, 10);
}

/**
 * Mensalidades FUTURAS já criadas (ex.: as 12 do anual) nasceram como PIX comum e não mudam de forma sozinhas. Aqui elas são
 * retiradas (do sistema e do Asaas) para o gerador recriá-las na forma nova: no cartão, no dia do vencimento; no PIX Automático,
 * até 10 dias antes, já ligadas à autorização. Só mexe em mensalidade em aberto, dentro do prazo e com vencimento a partir de
 * `aPartirDe`; vencidas, pagas, taxa de matrícula e produtos ficam como estão. Falha de uma não para as outras.
 */
export async function reprogramarCobrancasFuturas(
  admin: Admin,
  asaas: Pick<typeof AsaasClient, "deletePayment">,
  matriculaId: string,
  aPartirDe: string,
): Promise<{ retiradas: number }> {
  let retiradas = 0;
  for (const c of await cobrancasEmAberto(admin, matriculaId)) {
    if (c.status !== "pendente" || c.due_date < aPartirDe || c.product_id) continue;
    if ((c.description ?? "").startsWith(PREFIXO_TAXA_MATRICULA)) continue;
    // A mensalidade que o QR Code da autorização paga fica: o pagamento dela pode chegar depois da ativação.
    if ((c.notes ?? "").startsWith(MARCA_QR_PIX_AUTOMATICO)) continue;
    // Primeiro o banco: se a linha não pode sair (ex.: está num PIX único aberto), a cobrança fica intacta.
    const { error } = await admin.from("charges").delete().eq("id", c.id).eq("status", "pendente");
    if (error) {
      console.error("[forma-pagamento] cobrança futura não pôde ser reprogramada:", c.id, String(error.message ?? error).slice(0, 150));
      continue;
    }
    retiradas++;
    if (c.asaas_payment_id) {
      await asaas
        .deletePayment(c.asaas_payment_id)
        .catch((e) => console.error("[forma-pagamento] cobrança ficou órfã no Asaas:", c.asaas_payment_id, (e as Error).message.slice(0, 150)));
    }
  }
  return { retiradas };
}

export interface FormaDaMatricula {
  matriculaId: string;
  aluno: string;
  valorMensal: number;
  forma: "cartao" | "pix" | "pix_automatico";
  cartao: { brand: string | null; last4: string | null; status: string; motivo: string | null } | null;
  emAberto: { quantidade: number; total: number };
}

/** O que a tela "Forma de pagamento" mostra: só matrículas em que ESTA pessoa é a pagadora. Nunca devolve token nem IP. */
export async function listarFormasDoPagador(admin: Admin, userId: string): Promise<FormaDaMatricula[]> {
  const { data: gs } = await admin.from("guardians").select("id").eq("user_id", userId);
  const { data: ss } = await admin.from("students").select("id").eq("user_id", userId);
  const guardiaoIds = ((gs ?? []) as { id: string }[]).map((g) => g.id);
  const alunoIds = ((ss ?? []) as { id: string }[]).map((s) => s.id);

  const colunas =
    "id, status, payment_method, monthly_amount, pix_automatic_status, payer_guardian_id, students(full_name), cartoes_salvos:cartao_id(brand, last4, status, motivo_recusa)";
  const achadas: any[] = [];
  if (guardiaoIds.length) {
    const { data } = await admin.from("enrollments").select(colunas).in("payer_guardian_id", guardiaoIds).in("status", ["ativa", "pendente", "suspensa"]);
    achadas.push(...(data ?? []));
  }
  if (alunoIds.length) {
    // Aluno adulto que paga por si: sem responsável financeiro na matrícula.
    const { data } = await admin.from("enrollments").select(colunas).in("student_id", alunoIds).is("payer_guardian_id", null).in("status", ["ativa", "pendente", "suspensa"]);
    achadas.push(...(data ?? []));
  }
  const vistas = new Set<string>();
  const unicas = achadas.filter((m) => (vistas.has(m.id) ? false : (vistas.add(m.id), true)));

  const out: FormaDaMatricula[] = [];
  for (const m of unicas) {
    const abertas = await cobrancasEmAberto(admin, m.id);
    const c = m.cartoes_salvos as { brand: string | null; last4: string | null; status: string; motivo_recusa: string | null } | null;
    out.push({
      matriculaId: m.id,
      aluno: m.students?.full_name ?? "Aluno",
      valorMensal: Number(m.monthly_amount),
      forma: m.payment_method === "cartao_credito" ? "cartao" : m.pix_automatic_status === "ativa" || m.pix_automatic_status === "aguardando" ? "pix_automatico" : "pix",
      cartao: c && c.status !== "removido" ? { brand: c.brand, last4: c.last4, status: c.status, motivo: c.motivo_recusa } : null,
      emAberto: { quantidade: abertas.length, total: abertas.reduce((t, c2) => t + Number(c2.amount), 0) },
    });
  }
  return out;
}

/** Cancela o débito automático do PIX Automático (sem isso o banco do aluno continuaria debitando). */
async function cancelarPixAutomatico(admin: Admin, asaas: Pick<typeof AsaasClient, "cancelPixAutomaticAuthorization">, m: MatriculaCarregada) {
  if (!m.pix_automatic_authorization_id) return;
  await asaas.cancelPixAutomaticAuthorization(m.pix_automatic_authorization_id);
  await admin.from("enrollments").update({ pix_automatic_authorization_id: null, pix_automatic_status: null }).eq("id", m.id);
}

/**
 * Passa a matrícula para PIX. O cartão salvo é desativado. As cobranças em aberto que estavam como fatura de cartão ganham o
 * QR Code do PIX (multa e juros continuam os mesmos: são da cobrança, não da forma de pagar).
 */
export async function mudarParaPix(
  admin: Admin,
  args: { userId: string; matriculaId: string; asaas: Pick<typeof AsaasClient, "updatePayment" | "getPixQrCode" | "cancelPixAutomaticAuthorization"> },
): Promise<{ atualizadas: number }> {
  const m = await carregarDoPagador(admin, args.userId, args.matriculaId);
  if (m.payment_method !== "cartao_credito" && !m.pix_automatic_authorization_id) throw new FormaPagamentoError("Esta matrícula já é paga por PIX.");
  // Vindo do PIX Automático: cancela a autorização no Asaas (o banco para de debitar) e as mensalidades voltam a sair com QR Code.
  await cancelarPixAutomatico(admin, args.asaas, m);
  const { error } = await admin.from("enrollments").update({ payment_method: "pix", cartao_id: null }).eq("id", m.id);
  if (error) throw error;
  if (m.cartao_id) await marcarCartao(admin, m.cartao_id, "removido");

  let atualizadas = 0;
  for (const c of await cobrancasEmAberto(admin, m.id)) {
    if (!c.asaas_payment_id) continue;
    try {
      await args.asaas.updatePayment(c.asaas_payment_id, { billingType: "PIX" });
      const qr = await args.asaas.getPixQrCode(c.asaas_payment_id);
      await admin.from("charges").update({ payment_method: "pix", pix_qr_code: qr.encodedImage ?? null, pix_copy_paste: qr.payload ?? null }).eq("id", c.id);
      atualizadas++;
    } catch (e) {
      // Não desfaz a troca: a cobrança continua paga pela fatura do Asaas; o PIX dela sai na 2ª via.
      console.error("[forma-pagamento] cobrança não virou PIX:", c.id, (e as Error).message.slice(0, 150));
    }
  }
  return { atualizadas };
}

/**
 * Guarda um cartão novo e passa a matrícula a ser cobrada nele todo mês (serve para trocar o cartão, cadastrar depois de uma
 * recusa ou mudar do PIX para o cartão). Com `cobrarEmAberto`, as cobranças em aberto são pagas já neste cartão; o resultado é
 * por cobrança (a recusa de uma não impede a troca).
 */
export async function trocarCartaoDaMatricula(
  admin: Admin,
  args: {
    userId: string;
    matriculaId: string;
    cartao: CartaoPronto;
    remoteIp: string;
    cobrarEmAberto?: boolean;
    asaas: Pick<typeof AsaasClient, "getOrCreateCustomer" | "tokenizarCartao" | "cancelPixAutomaticAuthorization" | "pagarComToken"> &
      Partial<Pick<typeof AsaasClient, "deletePayment">>;
    aoPagar?: (chargeId: string) => Promise<void>;
    hoje?: string;
  },
): Promise<{ brand: string | null; last4: string | null; cobradas: { chargeId: string; ok: boolean; motivo?: string }[] }> {
  const m = await carregarDoPagador(admin, args.userId, args.matriculaId);
  const p = m.pagador;
  if (!p?.cpf || !p.email) throw new FormaPagamentoError("O cadastro do pagador precisa de CPF e e-mail para guardar o cartão.");

  const cpf = String(p.cpf).replace(/\D/g, "");
  const telefone = p.phone ? String(p.phone).replace(/\D/g, "") : undefined;
  const cliente = await args.asaas.getOrCreateCustomer({ name: p.full_name, cpfCnpj: cpf, email: p.email, mobilePhone: telefone });
  const novo = await salvarCartao(admin, {
    asaasCustomerId: cliente.id,
    cartao: args.cartao,
    titular: { name: p.full_name, email: p.email, cpfCnpj: cpf, mobilePhone: telefone },
    remoteIp: args.remoteIp,
    asaas: args.asaas,
  });

  try {
    // Vindo do PIX Automático: o débito do banco para antes de o cartão assumir (nunca os dois ao mesmo tempo).
    await cancelarPixAutomatico(admin, args.asaas, m);
    const { error } = await admin.from("enrollments").update({ cartao_id: novo.id, payment_method: "cartao_credito" }).eq("id", m.id);
    if (error) throw error;
  } catch (e) {
    await marcarCartao(admin, novo.id, "removido");
    throw e;
  }
  if (m.cartao_id && m.cartao_id !== novo.id) await marcarCartao(admin, m.cartao_id, "removido");

  const hoje = args.hoje ?? hojeBRT();
  const cobradas: { chargeId: string; ok: boolean; motivo?: string }[] = [];
  if (args.cobrarEmAberto) {
    for (const c of await cobrancasEmAberto(admin, m.id)) {
      // Só o que já venceu ou vence hoje: as parcelas futuras (anual tem 12 criadas) NUNCA são cobradas adiantado.
      if (!c.asaas_payment_id || c.due_date > hoje) continue;
      try {
        const r = await args.asaas.pagarComToken(c.asaas_payment_id, { creditCardToken: novo.token, remoteIp: args.remoteIp });
        const aprovada = ["CONFIRMED", "RECEIVED"].includes(String(r?.status ?? ""));
        await admin.from("charges").update({ payment_method: "cartao_credito" }).eq("id", c.id);
        if (aprovada && args.aoPagar) await args.aoPagar(c.id).catch((e) => console.error("[forma-pagamento] baixa falhou:", e));
        cobradas.push({ chargeId: c.id, ok: true });
      } catch (e) {
        const motivo = formatarMotivo(motivoDoAsaas(e));
        // A cobrança segue em aberto (fatura/PIX); o aluno vê o motivo e decide.
        cobradas.push({ chargeId: c.id, ok: false, motivo });
        await admin.from("cartoes_salvos").update({ status: "recusado", motivo_recusa: motivo }).eq("id", novo.id);
        break; // o cartão novo foi recusado: não insiste nas demais
      }
    }
  }
  // Parcelas futuras já criadas como PIX saem para o gerador recriá-las no cartão, no dia de cada vencimento.
  if (args.asaas.deletePayment) {
    await reprogramarCobrancasFuturas(admin, { deletePayment: args.asaas.deletePayment }, m.id, somarDias(hoje, 1));
  }
  return { brand: novo.brand, last4: novo.last4, cobradas };
}

/** Dias corridos mínimos para o Asaas aceitar um débito do PIX Automático (2 dias úteis cabem sempre em 4 corridos). */
export const FOLGA_PIX_AUTOMATICO_DIAS = 4;

/**
 * Passa a matrícula para PIX Automático. O Asaas só cria a autorização junto de um QR Code de pagamento: o pagador paga a
 * PRÓXIMA mensalidade em aberto por esse QR e, no mesmo passo, autoriza os débitos seguintes no banco. Nada é desfeito antes
 * disso: se ele não pagar o QR (vale 24 h), a mensalidade continua com o PIX comum de sempre. Quando o banco confirma, o
 * webhook liga o pagamento à mensalidade e reprograma as futuras (`aoAtivarPixAutomatico`).
 */
export async function iniciarPixAutomatico(
  admin: Admin,
  args: {
    userId: string;
    matriculaId: string;
    asaas: Pick<typeof AsaasClient, "getOrCreateCustomer" | "createPixAutomaticAuthorization" | "cancelPixAutomaticAuthorization">;
  },
): Promise<{ payload: string | null; encodedImage: string | null; valor: number; vencimento: string }> {
  const m = await carregarDoPagador(admin, args.userId, args.matriculaId);
  if (m.status !== "ativa") throw new FormaPagamentoError("Só matrícula ativa pode ir para o PIX Automático.");
  const p = m.pagador;
  if (!p?.cpf || !p.email) throw new FormaPagamentoError("O cadastro do pagador precisa de CPF e e-mail.");

  const abertas = (await cobrancasEmAberto(admin, m.id))
    .filter((c) => !c.product_id && !(c.description ?? "").startsWith(PREFIXO_TAXA_MATRICULA))
    .sort((a, b) => a.due_date.localeCompare(b.due_date));
  const primeira = abertas[0];
  if (!primeira) {
    throw new FormaPagamentoError("Não há mensalidade em aberto para o QR Code da autorização. Antecipe a próxima mensalidade e tente de novo.");
  }

  const cpf = String(p.cpf).replace(/\D/g, "");
  const telefone = p.phone ? String(p.phone).replace(/\D/g, "") : undefined;
  const cliente = await args.asaas.getOrCreateCustomer({ name: p.full_name, cpfCnpj: cpf, email: p.email, mobilePhone: telefone });

  // Autorização antiga (ex.: QR que venceu sem pagar) sai antes da nova: nunca duas ao mesmo tempo.
  await cancelarPixAutomatico(admin, args.asaas, m).catch((e) =>
    console.error("[forma-pagamento] autorização antiga não cancelou:", (e as Error).message.slice(0, 150)),
  );

  const autorizacao = await args.asaas.createPixAutomaticAuthorization({
    customerId: cliente.id,
    contractId: novoContrato(),
    startDate: proximoVencimento(primeira.due_date, m.due_day, 1),
    description: "Mensalidade FlowFight Academy",
    minLimitValue: limiteMinimoSugerido(m.monthly_amount),
    // Descrição do QR Code: o Asaas recusa mais de 37 caracteres.
    immediateQrCode: { expirationSeconds: 86400, originalValue: Number(primeira.amount), description: "Mensalidade FlowFight Academy" },
  });

  const { error } = await admin
    .from("enrollments")
    .update({ pix_automatic_authorization_id: autorizacao.id, pix_automatic_status: "aguardando", payment_method: "pix", cartao_id: null })
    .eq("id", m.id);
  if (error) {
    await args.asaas.cancelPixAutomaticAuthorization(autorizacao.id).catch(() => {});
    throw error;
  }
  if (m.cartao_id) await marcarCartao(admin, m.cartao_id, "removido");
  // Marca a mensalidade que este QR Code paga (o webhook a encontra por aqui).
  await admin.from("charges").update({ notes: `${MARCA_QR_PIX_AUTOMATICO}${autorizacao.id}` }).eq("id", primeira.id);
  return { payload: autorizacao.payload, encodedImage: autorizacao.encodedImage, valor: Number(primeira.amount), vencimento: primeira.due_date };
}

/** Autorização ATIVA (webhook): as mensalidades futuras já criadas saem para o gerador recriá-las ligadas à autorização. */
export async function aoAtivarPixAutomatico(
  admin: Admin,
  asaas: Pick<typeof AsaasClient, "deletePayment">,
  autorizacaoId: string,
  hoje: string = hojeBRT(),
): Promise<{ retiradas: number }> {
  const { data } = await admin.from("enrollments").select("id").eq("pix_automatic_authorization_id", autorizacaoId).limit(1).maybeSingle();
  if (!data?.id) return { retiradas: 0 };
  return reprogramarCobrancasFuturas(admin, asaas, data.id, somarDias(hoje, FOLGA_PIX_AUTOMATICO_DIAS));
}

export type FormaParaAdmin = FormaDaMatricula & { pixAutomatico: string | null };

/** Forma de pagamento das matrículas de UM aluno, para a ficha do aluno (só administração). Nunca devolve token nem IP. */
export async function formasDoAlunoParaAdmin(admin: Admin, userId: string, studentId: string): Promise<FormaParaAdmin[]> {
  if (!(await ehAdmin(admin, userId))) throw new FormaPagamentoError(NAO_ENCONTRADA);
  const { data } = await admin
    .from("enrollments")
    .select("id, status, payment_method, monthly_amount, pix_automatic_status, students(full_name), cartoes_salvos:cartao_id(brand, last4, status, motivo_recusa)")
    .eq("student_id", studentId)
    .in("status", ["ativa", "pendente", "suspensa"]);
  const out: FormaParaAdmin[] = [];
  for (const m of (data ?? []) as any[]) {
    const abertas = await cobrancasEmAberto(admin, m.id);
    const c = m.cartoes_salvos as { brand: string | null; last4: string | null; status: string; motivo_recusa: string | null } | null;
    out.push({
      matriculaId: m.id,
      aluno: m.students?.full_name ?? "Aluno",
      valorMensal: Number(m.monthly_amount),
      forma: m.payment_method === "cartao_credito" ? "cartao" : m.pix_automatic_status === "ativa" || m.pix_automatic_status === "aguardando" ? "pix_automatico" : "pix",
      cartao: c && c.status !== "removido" ? { brand: c.brand, last4: c.last4, status: c.status, motivo: c.motivo_recusa } : null,
      emAberto: { quantidade: abertas.length, total: abertas.reduce((t, c2) => t + Number(c2.amount), 0) },
      pixAutomatico: m.pix_automatic_status ?? null,
    });
  }
  return out;
}

/**
 * Paga SÓ ESTA cobrança por PIX, sem trocar a forma de pagamento da matrícula: quem paga no cartão e ficou com a fatura do mês
 * em aberto (cartão recusado, por exemplo) resolve este mês pelo QR Code e, no mês seguinte, o cartão volta a ser cobrado
 * sozinho. Por isso o cartão que estava "recusado" volta a "ativo": o próximo vencimento tenta nele de novo.
 */
export async function pagarCobrancaComPix(
  admin: Admin,
  args: { userId: string; chargeId: string; asaas: Pick<typeof AsaasClient, "updatePayment" | "getPixQrCode"> },
): Promise<{ payload: string | null; encodedImage: string | null }> {
  const { data: c } = await admin
    .from("charges")
    .select("id, status, enrollment_id, asaas_payment_id, pix_copy_paste, pix_qr_code")
    .eq("id", args.chargeId)
    .maybeSingle();
  if (!c?.enrollment_id) throw new FormaPagamentoError("Cobrança não encontrada.");
  const m = await carregarDoPagador(admin, args.userId, c.enrollment_id);
  if (!ABERTAS.includes(c.status)) throw new FormaPagamentoError("Esta cobrança não está mais em aberto.");
  if (!c.asaas_payment_id) throw new FormaPagamentoError("Esta cobrança ainda não tem pagamento gerado. Fale com a recepção.");

  let payload: string | null = c.pix_copy_paste ?? null;
  let encodedImage: string | null = c.pix_qr_code ?? null;
  if (!payload) {
    await args.asaas.updatePayment(c.asaas_payment_id, { billingType: "PIX" });
    const qr = await args.asaas.getPixQrCode(c.asaas_payment_id);
    payload = qr.payload ?? null;
    encodedImage = qr.encodedImage ?? null;
    const { error } = await admin.from("charges").update({ payment_method: "pix", pix_qr_code: encodedImage, pix_copy_paste: payload }).eq("id", c.id);
    if (error) throw error;
  }
  // A matrícula continua no cartão: no próximo vencimento ele é cobrado de novo.
  if (m.cartao?.status === "recusado") {
    await admin.from("cartoes_salvos").update({ status: "ativo", motivo_recusa: null }).eq("id", m.cartao.id);
  }
  return { payload, encodedImage };
}
