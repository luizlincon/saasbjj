import type { Canal, TipoAviso } from "./tipos";

/** Cobrança com o que a régua precisa saber da matrícula e do aluno. */
export interface CobrancaRegua {
  id: string;
  /** `YYYY-MM-DD`. */
  dueDate: string;
  status: "pendente" | "vencido" | "pago" | "cancelado" | "estornado";
  matriculaStatus: string;
  alunoStatus: string;
}

export interface DevidoNaRegua {
  tipo: "lembrete_vespera" | "vencimento" | "atraso";
  /** Nível do aviso: 0 = primeiro, 3 e 7 = lembretes de atraso nesses dias. Entra na chave de idempotência. */
  n: 0 | 3 | 7;
  diasAtraso: number;
}

const DIA_MS = 86_400_000;

/** Cadastro (matrícula pendente) com mais atraso que isto deixa de receber cobrança automática. */
export const DIAS_MAXIMOS_DE_ATRASO_DE_CADASTRO = 14;

/** Dias de `a` até `b` (`YYYY-MM-DD`); positivo quando `b` é depois de `a`. */
function diasEntre(a: string, b: string): number {
  return Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / DIA_MS);
}

/**
 * Que avisos de cobrança estão devidos hoje (`hoje` em Brasília, `YYYY-MM-DD`). Só conta matrícula `ativa`
 * de aluno `ativo`/`inadimplente`: é o que o motor financeiro efetivamente considera (o enum de
 * `enrollments.status` não tem `inadimplente` nem `aguardando_pagamento`).
 *
 * No atraso devolve só o nível mais alto já atingido (0, 3 ou 7). A chave de idempotência garante que cada
 * nível sai uma vez por destinatário e canal.
 */
export function avisosDevidos(c: CobrancaRegua, hoje: string): DevidoNaRegua[] {
  // Matrícula `pendente` = cadastro que ainda não pagou a PRIMEIRA cobrança (o aluno fica `inativo` até lá). Esse cliente também
  // precisa do "vence amanhã/hoje" e do atraso: antes ficava de fora e ninguém o avisava. Depois de 14 dias de atraso o cadastro
  // é tratado como abandonado (vira lead em Oportunidades) e a régua para de cobrar.
  const pendente = c.matriculaStatus === "pendente";
  if (c.matriculaStatus !== "ativa" && !pendente) return [];
  const alunoElegivel = c.alunoStatus === "ativo" || c.alunoStatus === "inadimplente" || (pendente && c.alunoStatus === "inativo");
  if (!alunoElegivel) return [];
  if (c.status !== "pendente" && c.status !== "vencido") return [];

  const diasAtraso = diasEntre(c.dueDate, hoje);

  if (c.status === "vencido" || diasAtraso > 0) {
    const dias = Math.max(diasAtraso, 0);
    if (pendente && dias > DIAS_MAXIMOS_DE_ATRASO_DE_CADASTRO) return [];
    const n = dias >= 7 ? 7 : dias >= 3 ? 3 : 0;
    return [{ tipo: "atraso", n, diasAtraso: dias }];
  }
  if (diasAtraso === -1) return [{ tipo: "lembrete_vespera", n: 0, diasAtraso: 0 }];
  if (diasAtraso === 0) return [{ tipo: "vencimento", n: 0, diasAtraso: 0 }];
  return [];
}

/**
 * Tipos de cobrança que PODEM sair por WhatsApp: o do dia do vencimento e o de atraso (só se a fatura não foi paga, o que o
 * envio reconfere). A véspera ("vence amanhã") não sai por WhatsApp; segue pelo e-mail. Para voltar a mandar os outros por WhatsApp, basta incluí-los aqui.
 */
export const TIPOS_DE_COBRANCA_NO_WHATSAPP: readonly string[] = ["vencimento", "atraso"];

const TIPOS_DA_REGUA = ["lembrete_vespera", "vencimento", "atraso"];

/** O aviso de cobrança `tipo` pode sair por WhatsApp? (Tipos fora da régua de cobrança não são afetados.) */
export function whatsappPermitido(tipo: string): boolean {
  return !TIPOS_DA_REGUA.includes(tipo) || TIPOS_DE_COBRANCA_NO_WHATSAPP.includes(tipo);
}

/** Chave única de um aviso: o banco recusa a segunda linha com a mesma chave, o que impede duplicata. */
export function chaveAviso(p: {
  tipo: TipoAviso;
  chargeId: string;
  n: number;
  destinatarioId: string;
  canal: Canal;
}): string {
  return `${p.tipo}:${p.chargeId}:${p.n}:${p.destinatarioId}:${p.canal}`;
}
