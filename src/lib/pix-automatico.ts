/**
 * Pix Automático (autorização de débito recorrente no Pix). Regras puras, sem rede nem banco.
 *
 * Como o Asaas entrega: o QR Code do 1º pagamento já carrega a autorização (o aluno paga e autoriza de uma vez).
 * Depois de ATIVA, cada mensalidade que o sistema cria leva o id da autorização e o banco do aluno debita sozinho
 * no vencimento. O Asaas só aceita criar a cobrança com 2 a 10 dias úteis de antecedência.
 */

export type SituacaoPixAutomatico = "aguardando" | "ativa" | "recusada" | "cancelada" | "expirada";

export const ROTULO_PIX_AUTOMATICO: Record<SituacaoPixAutomatico, string> = {
  aguardando: "Aguardando autorização",
  ativa: "Ativo",
  recusada: "Recusado pelo banco",
  cancelada: "Cancelado",
  expirada: "Encerrado",
};

/** Dias corridos de antecedência das cobranças de quem usa Pix Automático (cabe nos 10 dias úteis do Asaas). */
export const ANTECEDENCIA_PIX_AUTOMATICO_DIAS = 10;

/**
 * Marca (em `charges.notes`) a mensalidade que o QR Code de uma autorização vai pagar, quando a matrícula já existia e
 * trocou de forma de pagamento. Serve para o webhook achar a mensalidade certa e para ela não ser reprogramada antes de paga.
 */
export const MARCA_QR_PIX_AUTOMATICO = "pix-automatico:";

/** Até 3 novas tentativas nos 7 dias seguintes ao vencimento, quando faltar saldo. */
export const POLITICA_DE_RETENTATIVA = "ALLOW_THREE_IN_SEVEN_DAYS" as const;

/** O limite que o pagador pode definir no banco precisa comportar reajuste e multa/juros: piso de 1,5× a mensalidade. */
export function limiteMinimoSugerido(valorMensal: number): number {
  return Math.round(valorMensal * 1.5 * 100) / 100;
}

/** `contractId` do Asaas (até 35 caracteres): um identificador novo de 32 caracteres para cada autorização. */
export function novoContrato(): string {
  return crypto.randomUUID().replace(/-/g, "");
}

const POR_EVENTO: Record<string, SituacaoPixAutomatico> = {
  PIX_AUTOMATIC_RECURRING_AUTHORIZATION_CREATED: "aguardando",
  PIX_AUTOMATIC_RECURRING_AUTHORIZATION_ACTIVATED: "ativa",
  PIX_AUTOMATIC_RECURRING_AUTHORIZATION_REFUSED: "recusada",
  PIX_AUTOMATIC_RECURRING_AUTHORIZATION_CANCELLED: "cancelada",
  PIX_AUTOMATIC_RECURRING_AUTHORIZATION_EXPIRED: "expirada",
};

/** Situação da autorização que o evento do webhook informa (`null` se o evento não é de autorização). */
export function situacaoDoEvento(evento: string): SituacaoPixAutomatico | null {
  return POR_EVENTO[evento] ?? null;
}

export interface AutorizacaoDoEvento {
  id: string | null;
  contractId: string | null;
}

/**
 * Acha a autorização dentro do corpo do webhook sem depender do nome da chave (a documentação não fixa): é o primeiro
 * objeto que tem `frequency` junto de `id` ou `contractId`.
 */
export function extrairAutorizacao(corpo: unknown): AutorizacaoDoEvento | null {
  const visitar = (v: unknown, profundidade: number): AutorizacaoDoEvento | null => {
    if (!v || typeof v !== "object" || profundidade > 3) return null;
    const o = v as Record<string, unknown>;
    if ("frequency" in o && (typeof o["id"] === "string" || typeof o["contractId"] === "string")) {
      return {
        id: typeof o["id"] === "string" ? o["id"] : null,
        contractId: typeof o["contractId"] === "string" ? o["contractId"] : null,
      };
    }
    for (const filho of Object.values(o)) {
      const r = visitar(filho, profundidade + 1);
      if (r) return r;
    }
    return null;
  };
  return visitar(corpo, 0);
}

/**
 * Texto da legenda mostrada ao aluno na matrícula. Fica aqui (e não na tela) para ser a mesma em qualquer lugar
 * e para os testes impedirem que prometa o que o sistema não faz.
 */
export const LEGENDA_PIX_AUTOMATICO = {
  titulo: "Como funciona o PIX Automático",
  passos: [
    "Hoje: você paga o primeiro valor por este QR Code e, no mesmo passo, autoriza os débitos mensais no app do seu banco.",
    "Todo mês: alguns dias antes do vencimento o banco agenda a cobrança e, no dia, debita sozinho. Sem boleto, sem QR Code e sem precisar lembrar.",
    "Você vê e controla tudo no app do seu banco, na área de Pix Automático / Autorizações. Pode cancelar quando quiser por lá.",
    "Se faltar saldo no dia, o banco e o sistema tentam de novo nos 7 dias seguintes. Sem sucesso, a mensalidade fica em atraso, como qualquer outra.",
  ],
  aviso:
    "Seu banco precisa oferecer o Pix Automático. Se não oferecer, escolha PIX comum. O valor debitado é sempre o da mensalidade do seu plano.",
} as const;
