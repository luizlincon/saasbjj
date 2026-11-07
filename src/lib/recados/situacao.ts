import { recadoVigente, type Recado } from "./regras";

export type SituacaoRecado = "vigente" | "agendado" | "encerrado" | "desativado";

/** Situação para a lista da administração. Desativado vence qualquer período. */
export function situacaoRecado(
  recado: Pick<Recado, "ativo" | "inicio" | "fim">,
  agora: Date,
): SituacaoRecado {
  if (!recado.ativo) return "desativado";
  if (recadoVigente(recado, agora)) return "vigente";
  return Date.parse(recado.inicio) > agora.getTime() ? "agendado" : "encerrado";
}

export type TomSituacao = "ok" | "aviso" | "neutro";

const ROTULOS: Record<SituacaoRecado, { texto: string; tom: TomSituacao }> = {
  vigente: { texto: "Vigente", tom: "ok" },
  agendado: { texto: "Agendado", tom: "aviso" },
  encerrado: { texto: "Encerrado", tom: "neutro" },
  desativado: { texto: "Desativado", tom: "neutro" },
};

export function rotuloSituacao(situacao: SituacaoRecado): { texto: string; tom: TomSituacao } {
  return ROTULOS[situacao];
}
