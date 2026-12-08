import type { MotivoRecusaGeo } from "@/lib/geo";
import type { StatusPresenca } from "@/services/facial-attendance.server";

/**
 * Textos do check-in pelo celular. PRIVACIDADE: a tela do aluno (e a de um responsável, que pode ser outra
 * pessoa olhando por cima do ombro) nunca cita pagamento, atraso, pendência nem valor. Para qualquer caso
 * financeiro, bloqueio ou matrícula, o texto é só "procure a recepção".
 */

export interface MensagemCheckin {
  ok: boolean;
  texto: string;
}

export type EntradaMensagemCheckin =
  | { aceito: false; motivo: MotivoRecusaGeo }
  | { aceito: true; status: StatusPresenca; turma: string | null };

const PROCURE_RECEPCAO = "Procure a recepção.";

export function mensagemRecusaGeo(motivo: MotivoRecusaGeo): string {
  switch (motivo) {
    case "sem_configuracao":
      return "O check-in pelo celular ainda não está disponível. Procure a recepção.";
    case "coordenadas_invalidas":
      return "Não foi possível ler a sua localização. Tente de novo.";
    case "precisao_ruim":
      return "O GPS do celular está impreciso. Vá para um lugar aberto, ative a localização precisa e tente de novo.";
    case "fora_do_raio":
      return "Você precisa estar na academia para fazer o check-in.";
  }
}

export function mensagemCheckin(r: EntradaMensagemCheckin): MensagemCheckin {
  if (!r.aceito) return { ok: false, texto: mensagemRecusaGeo(r.motivo) };

  switch (r.status) {
    case "PRESENCA_REGISTRADA":
      return {
        ok: true,
        texto: r.turma
          ? `Presença registrada na turma ${r.turma}. Bom treino!`
          : "Presença registrada. Bom treino!",
      };
    case "PRESENCA_COM_PENDENCIA":
      return { ok: true, texto: `Presença registrada. ${PROCURE_RECEPCAO}` };
    case "ALREADY_PRESENT":
      return { ok: true, texto: "Sua presença de hoje já estava registrada." };
    case "FORA_DO_HORARIO":
      return {
        ok: false,
        texto: "Não há aula neste horário. O check-in abre 30 minutos antes do início da aula.",
      };
    case "WEEKLY_LIMIT_REACHED":
      return { ok: false, texto: "Você já fez as aulas da semana previstas no seu plano." };
    case "AMBIGUOUS_CLASS":
      return { ok: false, texto: `Há mais de uma aula neste horário. ${PROCURE_RECEPCAO}` };
    case "ALUNO_NAO_ENCONTRADO":
      return { ok: false, texto: `Aluno não encontrado. ${PROCURE_RECEPCAO}` };
    case "ACESSO_BLOQUEADO":
    case "MATRICULA_INATIVA":
    case "NAO_MATRICULADO_NA_TURMA":
    case "SEM_CONSENTIMENTO_VALIDO":
    case "PERFIL_INVALIDO":
      // Sem motivo na tela (privacidade), mas diz O QUE aconteceu: o check-in não foi liberado, e a recepção é quem resolve.
      return { ok: false, texto: `Não foi possível liberar o seu check-in agora. ${PROCURE_RECEPCAO}` };
  }
}
