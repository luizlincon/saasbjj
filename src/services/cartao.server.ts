// Cartão salvo para a recorrência. Só servidor. O número do cartão nunca é gravado nem registrado: vai para o Asaas e volta
// um token, que fica em `cartoes_salvos` (coluna que nenhum usuário logado consegue ler).
import { AsaasClient } from "@/lib/payments/asaas.server";
import type { CartaoPronto } from "@/lib/cartao";

type Admin = any;

export interface TitularDoCartao {
  name: string;
  email: string;
  cpfCnpj: string;
  mobilePhone?: string | undefined;
}

/** Mensagem segura para o cliente: nunca repete a resposta bruta do Asaas. */
export class CartaoRecusadoError extends Error {
  constructor(message = "O cartão foi recusado. Confira os dados ou use outro cartão.") {
    super(message);
    this.name = "CartaoRecusadoError";
  }
}

/** Tokeniza no Asaas e grava o token. Devolve o id local do cartão. */
export async function salvarCartao(
  admin: Admin,
  args: { asaasCustomerId: string; cartao: CartaoPronto; titular: TitularDoCartao; remoteIp: string; asaas?: Pick<typeof AsaasClient, "tokenizarCartao"> },
): Promise<{ id: string; token: string; brand: string | null; last4: string | null }> {
  let tok: { token: string; brand: string | null; last4: string | null };
  try {
    tok = await (args.asaas ?? AsaasClient).tokenizarCartao({
      customer: args.asaasCustomerId,
      creditCard: {
        holderName: args.cartao.holderName,
        number: args.cartao.number,
        expiryMonth: args.cartao.expiryMonth,
        expiryYear: args.cartao.expiryYear,
        ccv: args.cartao.ccv,
      },
      creditCardHolderInfo: {
        name: args.titular.name,
        email: args.titular.email,
        cpfCnpj: args.titular.cpfCnpj,
        postalCode: args.cartao.postalCode,
        addressNumber: args.cartao.addressNumber,
        ...(args.titular.mobilePhone ? { mobilePhone: args.titular.mobilePhone } : {}),
      },
      remoteIp: args.remoteIp,
    });
  } catch (err) {
    // A mensagem do erro do Asaas pode ecoar campos; registra só que falhou.
    // Só o código HTTP: a mensagem do Asaas pode repetir os dados digitados.
    console.error("Cartão: tokenização falhou:", /Asaas API error: (\d{3})/.exec(String((err as Error)?.message))?.[1] ?? "sem resposta");
    throw new CartaoRecusadoError();
  }
  const { data, error } = await admin
    .from("cartoes_salvos")
    .insert({ asaas_customer_id: args.asaasCustomerId, token: tok.token, brand: tok.brand, last4: tok.last4, remote_ip: args.remoteIp, status: "ativo" })
    .select("id")
    .single();
  if (error) throw error;
  return { id: data.id as string, token: tok.token, brand: tok.brand, last4: tok.last4 };
}

export async function marcarCartao(admin: Admin, cartaoId: string, status: "ativo" | "recusado" | "removido", motivo?: string) {
  await admin
    .from("cartoes_salvos")
    .update({ status, motivo_recusa: status === "recusado" ? (motivo ?? "recusado").slice(0, 200) : null })
    .eq("id", cartaoId);
}

export async function carregarCartao(admin: Admin, cartaoId: string) {
  const { data } = await admin
    .from("cartoes_salvos")
    .select("id, token, status, remote_ip, asaas_customer_id")
    .eq("id", cartaoId)
    .maybeSingle();
  return (data ?? null) as { id: string; token: string; status: string; remote_ip: string | null; asaas_customer_id: string } | null;
}

export class CartaoNegadoError extends Error {}

/**
 * Troca o cartão salvo de uma matrícula. Só quem PAGA (o responsável, ou o próprio aluno adulto) ou a administração.
 * O cartão novo vale para as próximas mensalidades; o antigo é desativado. Não cobra nada agora.
 */
export async function trocarCartaoDaMatricula(
  admin: Admin,
  args: {
    userId: string;
    matriculaId: string;
    cartao: CartaoPronto;
    remoteIp: string;
    asaas: Pick<typeof AsaasClient, "getOrCreateCustomer" | "tokenizarCartao">;
  },
): Promise<{ brand: string | null; last4: string | null }> {
  const { data: m } = await admin
    .from("enrollments")
    .select(
      "id, payment_method, cartao_id, payer_guardian_id, status, students(full_name, cpf, email, phone, user_id), guardians:payer_guardian_id(full_name, cpf, email, phone, user_id)",
    )
    .eq("id", args.matriculaId)
    .maybeSingle();
  if (!m) throw new CartaoNegadoError("Matrícula não encontrada.");

  const pagador = (m.guardians ?? m.students) as { full_name: string; cpf: string | null; email: string | null; phone: string | null; user_id: string | null } | null;
  const ehPagador = !!pagador?.user_id && pagador.user_id === args.userId;
  let permitido = ehPagador;
  if (!permitido) {
    const { data: papel } = await admin
      .from("user_roles")
      .select("role")
      .eq("user_id", args.userId)
      .in("role", ["admin", "admin_master"])
      .limit(1)
      .maybeSingle();
    permitido = !!papel;
  }
  // Mesma resposta para "não existe" e "não é seu": ninguém descobre matrículas alheias.
  if (!permitido) throw new CartaoNegadoError("Matrícula não encontrada.");
  if (m.payment_method !== "cartao_credito") throw new CartaoNegadoError("Esta matrícula não é paga no cartão.");
  if (!pagador?.cpf || !pagador?.email) throw new CartaoNegadoError("O cadastro do pagador precisa de CPF e e-mail para guardar o cartão.");

  const cpf = String(pagador.cpf).replace(/\D/g, "");
  const nome = String(pagador.full_name);
  const telefone = pagador.phone ? String(pagador.phone).replace(/\D/g, "") : undefined;
  const cliente = await args.asaas.getOrCreateCustomer({ name: nome, cpfCnpj: cpf, email: pagador.email, mobilePhone: telefone });
  const novo = await salvarCartao(admin, {
    asaasCustomerId: cliente.id,
    cartao: args.cartao,
    titular: { name: nome, email: pagador.email, cpfCnpj: cpf, mobilePhone: telefone },
    remoteIp: args.remoteIp,
    asaas: args.asaas,
  });
  const { error } = await admin.from("enrollments").update({ cartao_id: novo.id }).eq("id", args.matriculaId);
  if (error) {
    await marcarCartao(admin, novo.id, "removido");
    throw error;
  }
  if (m.cartao_id && m.cartao_id !== novo.id) await marcarCartao(admin, m.cartao_id, "removido");
  return { brand: novo.brand, last4: novo.last4 };
}
