import type { TipoAviso } from "./tipos";

/**
 * Chaves de liga/desliga dos avisos (tela `/avisos`). Cada tipo de aviso da fila tem a sua; os avisos que vão direto ao dono
 * (loja e matrícula) não passam pela fila e ganham chave própria. Chave SEM linha no banco = ligada (o comportamento de sempre).
 */
export type ChaveDoDono = "loja_dono" | "matricula_dono" | "pagamento_solto_dono";
export type ChaveDeAviso = TipoAviso | ChaveDoDono;

export interface DefinicaoDeChave {
  chave: ChaveDeAviso;
  titulo: string;
  descricao: string;
}

export interface GrupoDeChaves {
  grupo: string;
  chaves: DefinicaoDeChave[];
}

export const GRUPOS_DE_CHAVES: GrupoDeChaves[] = [
  {
    grupo: "Cobrança (aluno / responsável)",
    chaves: [
      { chave: "lembrete_vespera", titulo: "Lembrete: vence amanhã", descricao: "Um dia antes do vencimento da mensalidade." },
      { chave: "vencimento", titulo: "Vence hoje", descricao: "No dia do vencimento." },
      { chave: "atraso", titulo: "Em atraso", descricao: "Cobrança vencida e não paga." },
      { chave: "cobranca_avulsa", titulo: "Cobrança de produto", descricao: "Produto cobrado do aluno (cobrança avulsa)." },
    ],
  },
  {
    grupo: "Aluno (relacionamento)",
    chaves: [
      { chave: "ausencia", titulo: "Ausência", descricao: "Aluno sem treinar há mais de uma semana." },
      { chave: "matricula_confirmada", titulo: "Matrícula confirmada", descricao: "Boas-vindas ao pagar a primeira cobrança." },
      { chave: "graduacao", titulo: "Graduação", descricao: "Novo grau ou faixa." },
      { chave: "quest_desafio", titulo: "FlowFight Quest: novo desafio", descricao: "Desafio Kids do dia, aos responsáveis." },
    ],
  },
  {
    grupo: "Aula experimental",
    chaves: [
      { chave: "experimental_agendada", titulo: "Agendada (visitante)", descricao: "Confirmação ao agendar." },
      { chave: "experimental_lembrete", titulo: "Lembrete 1h antes (visitante)", descricao: "Uma hora antes da aula." },
      { chave: "experimental_pos", titulo: "Como foi? (visitante)", descricao: "No dia seguinte, às 10h." },
      { chave: "experimental_professor", titulo: "Aviso ao professor", descricao: "Professor avisado do agendamento." },
      { chave: "experimental_lembrete_professor", titulo: "Lembrete ao professor", descricao: "Lembrete da aula experimental ao professor." },
    ],
  },
  {
    grupo: "Equipe e dono",
    chaves: [
      { chave: "aviso_professor_atraso", titulo: "Aluno com pendência na turma", descricao: "Professor avisado quando aluno em atraso aparece na aula." },
      { chave: "wellhub_professor", titulo: "Wellhub: aviso ao professor", descricao: "Agendamento do Wellhub." },
      { chave: "loja_dono", titulo: "Loja: pedido pago ao dono", descricao: "WhatsApp ao dono quando um pedido da loja é pago ou estornado." },
      { chave: "matricula_dono", titulo: "Matrícula: aviso ao dono", descricao: "WhatsApp ao dono quando uma matrícula é confirmada." },
      { chave: "pagamento_solto_dono", titulo: "Pagamento sem cobrança: aviso ao dono", descricao: "WhatsApp ao dono quando entra um PIX que não foi ligado a nenhuma mensalidade (precisa de baixa manual)." },
    ],
  },
];

export const TODAS_AS_CHAVES: ChaveDeAviso[] = GRUPOS_DE_CHAVES.flatMap((g) => g.chaves.map((c) => c.chave));

export const ehChaveDeAviso = (v: string): v is ChaveDeAviso => (TODAS_AS_CHAVES as string[]).includes(v);

/** Estado de todas as chaves a partir das linhas do banco: o que não tem linha está ligado. */
export function estadoDasChaves(linhas: { chave: string; ligado: boolean }[]): Record<ChaveDeAviso, boolean> {
  const estado = Object.fromEntries(TODAS_AS_CHAVES.map((c) => [c, true])) as Record<ChaveDeAviso, boolean>;
  for (const l of linhas) if (ehChaveDeAviso(l.chave)) estado[l.chave] = l.ligado !== false;
  return estado;
}
