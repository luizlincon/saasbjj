import type { CanalEnvio, TipoAviso } from "@/lib/avisos/tipos";
import { postJson, resultadoDe } from "./http.server";

export interface ConfigMeta {
  phoneNumberId: string;
  token: string;
  /** `template_key` → nome do modelo aprovado pela Meta. */
  modelos: Record<string, string>;
}

/**
 * Os modelos da Meta têm parâmetros posicionais ({{1}}, {{2}}...). Esta é a ordem em que cada modelo
 * deve ser cadastrado na Meta.
 */
export const PARAMETROS_META: Record<TipoAviso, string[]> = {
  lembrete_vespera: ["nome", "aluno", "plano", "data_vencimento", "link_regularizacao"],
  vencimento: ["nome", "aluno", "plano", "data_vencimento", "link_regularizacao"],
  atraso: ["nome", "aluno", "dias_atraso", "link_regularizacao"],
  aviso_professor_atraso: ["aluno", "turma"],
  matricula_confirmada: ["nome", "aluno", "plano", "portal"],
  cobranca_avulsa: ["nome", "aluno", "produto", "valor", "data_vencimento", "link_regularizacao"],
  graduacao: ["nome", "aluno", "faixa"],
  ausencia: ["nome", "aluno", "dias"],
  experimental_agendada: ["nome", "aluno", "turma", "data", "hora", "endereco"],
  experimental_professor: ["aluno", "tipo", "turma", "data", "hora", "contato", "telefone"],
  wellhub_professor: ["aluno", "turma", "data", "hora"],
  quest_desafio: ["aluno", "tarefa"],
  experimental_lembrete: ["nome", "aluno", "turma", "hora"],
  experimental_lembrete_professor: ["aluno", "tipo", "turma", "hora"],
  experimental_pos: ["nome", "aluno", "link_matricula"],
};

/** WhatsApp Cloud API oficial. Mensagem iniciada pela empresa exige modelo aprovado. */
export function criarMeta(cfg: ConfigMeta, fetchFn: typeof fetch = fetch): CanalEnvio {
  const url = `https://graph.facebook.com/v21.0/${encodeURIComponent(cfg.phoneNumberId)}/messages`;
  return {
    async enviar(m) {
      const modelo = cfg.modelos[m.templateKey];
      // `templateKey` chega como string (vem do banco): chave desconhecida resulta em `undefined`.
      const ordem = (PARAMETROS_META as Record<string, string[] | undefined>)[m.templateKey];
      if (!modelo || !ordem) {
        return { ok: false, permanente: true, erro: `sem modelo aprovado para ${m.templateKey}` };
      }

      // A Meta recusa parâmetro vazio: melhor falhar aqui, com o nome da variável, do que receber um 400 genérico.
      const ausente = ordem.find((nome) => !m.variaveis[nome]);
      if (ausente) {
        return { ok: false, permanente: true, erro: `variável ausente para o modelo: ${ausente}` };
      }

      const resposta = await postJson(fetchFn, url, {
        headers: { Authorization: `Bearer ${cfg.token}` },
        corpo: {
          messaging_product: "whatsapp",
          to: m.destino,
          type: "template",
          template: {
            name: modelo,
            language: { code: "pt_BR" },
            components: [
              {
                type: "body",
                parameters: ordem.map((nome) => ({ type: "text", text: m.variaveis[nome] })),
              },
            ],
          },
        },
      });
      return resultadoDe(resposta, (corpo) => {
        const id = (corpo as { messages?: Array<{ id?: unknown }> } | null)?.messages?.[0]?.id;
        return typeof id === "string" && id ? id : undefined;
      });
    },
  };
}
