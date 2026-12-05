/**
 * Regras do ajuste manual de GÁS pela administração (Fase 9). Arquivo comum: a tela e o servidor usam os mesmos limites e os mesmos textos.
 * O banco confere tudo de novo (`ajustar_gas`).
 */

/** Maior ajuste, para mais ou para menos, numa vez só. */
export const AJUSTE_MAXIMO = 1000;
export const MOTIVO_MINIMO = 5;
export const MOTIVO_MAXIMO = 200;

export type MotivoDeRecusaDoAjuste =
  "quantidade_invalida" | "motivo_curto" | "aluno_nao_encontrado" | "saldo_insuficiente";

/** O texto para a tela de cada recusa. */
export const MENSAGEM_DO_AJUSTE: Record<MotivoDeRecusaDoAjuste, string> = {
  quantidade_invalida: `A quantidade precisa ser um número inteiro diferente de zero, de -${AJUSTE_MAXIMO} a ${AJUSTE_MAXIMO}.`,
  motivo_curto: `Explique o motivo do ajuste (pelo menos ${MOTIVO_MINIMO} letras): ele fica registrado na auditoria.`,
  aluno_nao_encontrado: "Não encontrei esse aluno.",
  saldo_insuficiente: "O ajuste deixaria o saldo do aluno negativo. Use um valor menor.",
};
