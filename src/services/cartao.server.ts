// Cartão salvo para a recorrência. Só servidor. O número do cartão nunca é gravado nem registrado: vai para o Asaas e volta
// um token, que fica em `cartoes_salvos` (coluna que nenhum usuário logado consegue ler).
import { AsaasClient } from "@/lib/payments/asaas.server";
import type { CartaoPronto } from "@/lib/cartao";
import { motivoDoAsaas } from "@/lib/payments/motivo-recusa";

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
    const http = /Asaas API error: (\d{3})/.exec(String((err as Error)?.message))?.[1];
    console.error("Cartão: tokenização falhou:", http ?? "sem resposta");
    // 401/403 não é problema do cartão do aluno: a conta do Asaas não tem o recurso liberado (ou a chave foi barrada).
    if (http === "401" || http === "403") {
      throw new CartaoRecusadoError("Pagamento por cartão indisponível no momento. Escolha PIX ou fale com a recepção.");
    }
    throw new CartaoRecusadoError(`Cartão não aceito: ${motivoDoAsaas(err).texto}`);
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

