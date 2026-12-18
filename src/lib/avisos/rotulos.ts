import type { StatusAviso, TipoAviso } from "./tipos";

export type TomAviso = "ok" | "aviso" | "erro" | "neutro";

const STATUS: Record<StatusAviso, { texto: string; tom: TomAviso }> = {
  pendente: { texto: "Na fila", tom: "neutro" },
  enviando: { texto: "Enviando", tom: "neutro" },
  enviada: { texto: "Enviada", tom: "ok" },
  falhou: { texto: "Falhou", tom: "erro" },
  cancelada: { texto: "Cancelada (já pago)", tom: "neutro" },
  // Estes dois significam que o cliente NÃO foi avisado: pedem atenção da administração.
  expirada: { texto: "Expirada (não enviada)", tom: "aviso" },
  sem_destino: { texto: "Sem contato", tom: "aviso" },
  lida: { texto: "Lida", tom: "ok" },
};

const TIPO: Record<TipoAviso, string> = {
  lembrete_vespera: "Lembrete: vence amanhã",
  vencimento: "Vence hoje",
  atraso: "Em atraso",
  aviso_professor_atraso: "Aluno com pendência na turma",
  matricula_confirmada: "Matrícula confirmada",
  cobranca_avulsa: "Cobrança de produto",
  graduacao: "Graduação",
  ausencia: "Ausência de mais de uma semana",
  experimental_agendada: "Aula experimental: agendada",
  experimental_professor: "Aula experimental: aviso ao professor",
  wellhub_professor: "Wellhub: aviso ao professor",
  quest_desafio: "FlowFight Quest: novo desafio",
  experimental_lembrete: "Aula experimental: 1h antes",
  experimental_lembrete_professor: "Aula experimental: lembrete ao professor",
  experimental_pos: "Aula experimental: dia seguinte",
};

export const rotuloStatus = (s: StatusAviso) => STATUS[s];
export const rotuloTipo = (t: TipoAviso) => TIPO[t];

const REENVIO_DE_LEMBRETE_ATE_H = 24;

/**
 * Se a tela `/avisos` oferece "Reenviar". Lembrete de véspera/vencimento fala de uma data ("vence amanhã",
 * "vence hoje"): depois de velho, reenviar diria uma coisa falsa ao cliente. `expirada` só reenvia atraso,
 * cujo texto continua verdadeiro enquanto a cobrança estiver aberta. Painel não é reenviado, e `sem_destino`
 * não tem para onde ir.
 */
export function podeReenviar(
  aviso: { tipo: TipoAviso; canal: string; status: StatusAviso; created_at: string },
  agora: Date = new Date(),
): boolean {
  if (aviso.canal === "painel") return false;
  const lembrete = aviso.tipo === "lembrete_vespera" || aviso.tipo === "vencimento";

  if (aviso.status === "expirada") return aviso.tipo === "atraso";
  if (aviso.status === "falhou") {
    if (!lembrete) return true;
    const idadeH = (agora.getTime() - Date.parse(aviso.created_at)) / 3_600_000;
    return idadeH <= REENVIO_DE_LEMBRETE_ATE_H;
  }
  return false;
}

/** Nome do aviso para o aluno/responsável. Tipo desconhecido (modelo novo, tela antiga) vira "Aviso", nunca quebra. */
export function rotuloAvisoDoAluno(tipo: string): string {
  return (Object.prototype.hasOwnProperty.call(TIPO, tipo) ? TIPO[tipo as TipoAviso] : "") || "Aviso";
}