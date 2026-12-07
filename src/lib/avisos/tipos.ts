export type Canal = "whatsapp" | "email" | "painel";

export type TipoAviso =
  | "lembrete_vespera"
  | "vencimento"
  | "atraso"
  | "aviso_professor_atraso"
  | "matricula_confirmada"
  | "cobranca_avulsa"
  | "graduacao"
  | "ausencia"
  | "experimental_agendada"
  | "experimental_professor"
  | "experimental_lembrete"
  | "experimental_lembrete_professor"
  | "experimental_pos"
  | "wellhub_professor"
  | "quest_desafio";

export type StatusAviso =
  | "pendente"
  | "enviando"
  | "enviada"
  | "falhou"
  | "cancelada"
  | "expirada"
  | "sem_destino"
  | "lida";

/** O que um provedor recebe para entregar. `painel` não passa por provedor. */
export interface MensagemEnvio {
  canal: "whatsapp" | "email";
  destino: string;
  assunto?: string | undefined;
  texto: string;
  templateKey: string;
  /** Variáveis do modelo; o provedor `meta` as envia como parâmetros posicionais. */
  variaveis: Record<string, string>;
  /**
   * Identifica a linha da fila. Provedores que aceitam chave de idempotência (Resend) a usam para que uma
   * nova tentativa depois de timeout não vire mensagem duplicada.
   */
  idempotencia?: string | undefined;
}

export interface ResultadoEnvio {
  ok: boolean;
  idExterno?: string | undefined;
  erro?: string | undefined;
  /** `true`: repetir não adianta (número inválido, credencial errada). Ausente/`false`: vale tentar de novo. */
  permanente?: boolean | undefined;
}

export interface CanalEnvio {
  enviar(m: MensagemEnvio): Promise<ResultadoEnvio>;
  /**
   * Opcional: o canal está pronto para enviar agora? `false` (WhatsApp desconectado, por exemplo) faz o ciclo adiar os avisos
   * SEM gastar tentativa: antes, 3 h de WhatsApp fora do ar esgotavam as 4 tentativas e o aviso virava `falhou` para sempre.
   */
  disponivel?(): Promise<boolean>;
}
