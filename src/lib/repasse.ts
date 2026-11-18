// Repasse do saldo do Asaas para a conta PJ. Regras puras (sem banco nem rede); o serviço está em `services/repasse.server.ts`.

/** Dias do mês (Brasília) em que o repasse sai. */
export const DIAS_DE_REPASSE = [6, 11, 16, 21, 26] as const;

/** Só a partir das 09:00 de Brasília (Pix de madrugada tem limite menor no banco). */
export const MINUTO_INICIAL_DO_REPASSE = 9 * 60;

/** Abaixo disto não vale transferir. */
export const VALOR_MINIMO_REPASSE = 1;

export type TipoChavePix = "CPF" | "CNPJ" | "EMAIL" | "PHONE" | "EVP";

export interface ConfigRepasse {
  ligado: boolean;
  chave: string;
  tipo: TipoChavePix;
}

/** Lê a configuração do ambiente. Padrão DESLIGADO; ligado só com `REPASSE_LIGADO=sim` E chave informada. */
export function configRepasse(env: Record<string, string | undefined>): ConfigRepasse {
  const chave = (env["REPASSE_PIX_CHAVE"] ?? "").trim();
  const tipoBruto = (env["REPASSE_PIX_TIPO"] ?? "EMAIL").trim().toUpperCase();
  const tipo = (["CPF", "CNPJ", "EMAIL", "PHONE", "EVP"] as const).find((t) => t === tipoBruto) ?? "EMAIL";
  return { ligado: (env["REPASSE_LIGADO"] ?? "").trim().toLowerCase() === "sim" && chave.length > 0, chave, tipo };
}

/**
 * Data (YYYY-MM-DD) do repasse que está devido agora, ou null. É o dia de repasse mais recente deste mês que já chegou
 * (se o servidor ficou fora no dia 6, o repasse sai no dia 7). Dias 1 a 5 não têm repasse (o do dia 26 já passou).
 */
export function repasseDevido(hojeISO: string, minutos: number): string | null {
  if (minutos < MINUTO_INICIAL_DO_REPASSE) return null;
  const dia = Number(hojeISO.slice(8, 10));
  const alvo = [...DIAS_DE_REPASSE].reverse().find((d) => d <= dia);
  return alvo ? `${hojeISO.slice(0, 8)}${String(alvo).padStart(2, "0")}` : null;
}

export interface RecebimentoDoEvento {
  asaasPaymentId: string;
  valorBruto: number;
  valorLiquido: number;
  forma: string | null;
  recebidoEm: string;
}

const centavos = (n: number) => Math.round(n * 100) / 100;

/**
 * Pagamento que realmente entrou no saldo, a partir do evento `PAYMENT_RECEIVED`. Fica de fora o que não é dinheiro na conta:
 * baixa manual ("recebido em dinheiro", status RECEIVED_IN_CASH) e qualquer coisa sem status RECEIVED. Cartão só gera
 * RECEIVED quando o Asaas libera o valor (cerca de 32 dias depois), que é exatamente quando pode ser repassado.
 */
export function recebimentoDoEvento(payment: unknown, hojeISO: string): RecebimentoDoEvento | null {
  const p = payment as Record<string, unknown> | null | undefined;
  if (!p || typeof p !== "object" || typeof p["id"] !== "string" || !p["id"]) return null;
  if (p["status"] !== "RECEIVED") return null;
  const bruto = Number(p["value"]);
  if (!Number.isFinite(bruto) || bruto <= 0) return null;
  const liquidoBruto = Number(p["netValue"]);
  const liquido = Number.isFinite(liquidoBruto) && liquidoBruto >= 0 && liquidoBruto <= bruto ? liquidoBruto : bruto;
  const data = typeof p["paymentDate"] === "string" && /^\d{4}-\d{2}-\d{2}$/.test(p["paymentDate"]) ? p["paymentDate"] : hojeISO;
  return {
    asaasPaymentId: p["id"],
    valorBruto: centavos(bruto),
    valorLiquido: centavos(liquido),
    forma: typeof p["billingType"] === "string" ? p["billingType"] : null,
    recebidoEm: data,
  };
}

/** Soma em centavos inteiros (evita 0,1 + 0,2 ≠ 0,3). */
export function somarValores(valores: number[]): number {
  return valores.reduce((acc, v) => acc + Math.round(v * 100), 0) / 100;
}

export const mesmaChave = (a: string | null | undefined, b: string | null | undefined) =>
  !!a && !!b && a.trim().toLowerCase() === b.trim().toLowerCase();

export interface PedidoDeSaque {
  type?: unknown;
  transfer?: {
    id?: unknown;
    value?: unknown;
    externalReference?: unknown;
    pixAddressKey?: unknown;
    bankAccount?: { pixAddressKey?: unknown } | null;
  } | null;
}

export interface RepasseConhecido {
  id: string;
  valor: number;
  status: string;
  /** Soma do livro-caixa já ligada a este repasse (a prova de que o valor é nosso). */
  somaDoLivro: number;
}

export type Decisao = { aprovar: true } | { aprovar: false; motivo: string };

/**
 * O Asaas pergunta ao portal antes de liberar um saque. Só aprova a transferência que o próprio portal pediu: mesmo
 * identificador (externalReference = id do repasse), valor igual ao repasse E à soma do livro-caixa, e chave de destino
 * igual à configurada (quando o Asaas informar a chave). Tudo o mais (outros tipos, outras chaves, outros valores) é recusado.
 */
export function decidirSaque(pedido: PedidoDeSaque | null, repasse: RepasseConhecido | null, config: ConfigRepasse): Decisao {
  if (!config.ligado) return { aprovar: false, motivo: "repasse desligado" };
  if (!pedido || pedido.type !== "TRANSFER" || !pedido.transfer) return { aprovar: false, motivo: "operacao nao prevista" };
  if (!repasse) return { aprovar: false, motivo: "transferencia desconhecida" };
  if (repasse.status !== "em_andamento" && repasse.status !== "enviado") return { aprovar: false, motivo: "repasse nao esta aberto" };
  const valor = Number(pedido.transfer.value);
  if (!Number.isFinite(valor) || centavos(valor) !== centavos(repasse.valor)) return { aprovar: false, motivo: "valor diferente do repasse" };
  if (centavos(repasse.somaDoLivro) !== centavos(repasse.valor)) return { aprovar: false, motivo: "valor nao confere com o livro-caixa" };
  const chave = pedido.transfer.pixAddressKey ?? pedido.transfer.bankAccount?.pixAddressKey;
  if (chave !== undefined && chave !== null && !mesmaChave(String(chave), config.chave)) return { aprovar: false, motivo: "chave de destino diferente" };
  return { aprovar: true };
}
