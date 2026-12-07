import { renderTemplate } from "@/lib/whatsapp";
import type { TipoAviso } from "./tipos";

/** Assunto do e-mail por tipo de aviso. O WhatsApp não usa assunto. */
export const ASSUNTO: Record<TipoAviso, string> = {
  lembrete_vespera: "Sua mensalidade vence amanhã",
  vencimento: "Sua mensalidade vence hoje",
  atraso: "Mensalidade em atraso",
  aviso_professor_atraso: "Aluno com pendência na turma",
  matricula_confirmada: "Matrícula confirmada: bem-vindo(a) à Progressive",
  cobranca_avulsa: "Nova cobrança da academia",
  graduacao: "Parabéns pela graduação!",
  ausencia: "Sentimos a sua falta nos treinos",
  experimental_agendada: "Sua aula experimental está agendada",
  experimental_professor: "Aula experimental agendada",
  experimental_lembrete: "Sua aula experimental começa em 1 hora",
  experimental_lembrete_professor: "Aula experimental daqui a 1 hora",
  experimental_pos: "Como foi a sua aula experimental?",
  wellhub_professor: "Wellhub: aula experimental agendada",
  quest_desafio: "A Progressive tem um novo desafio!",
};

/** Preenche as variáveis `{{chave}}` do modelo; variável ausente vira texto vazio. */
export function montarMensagem(corpo: string, vars: Record<string, string>): string {
  return renderTemplate(corpo, vars);
}
