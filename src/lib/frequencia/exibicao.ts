import type { Belt } from "@/lib/checkmat";
import type { Evolucao } from "./evolucao";

/** Textos e rótulos das telas de evolução e de check-in (lógica pura, testável sem React). */

export interface DescricaoEvolucao {
  temMeta: boolean;
  proximaFaixa: Belt | null;
  /** "60 de 120 aulas" (com meta) ou "60 aulas" (sem regra cadastrada). */
  aulas: string;
  /** Frase de situação; `null` sem meta (a tela mostra só as presenças). */
  situacao: string | null;
  pronto: boolean;
  percentual: number;
}

const aulasTexto = (n: number) => `${n} ${n === 1 ? "aula" : "aulas"}`;

export function descreverEvolucao(e: Evolucao): DescricaoEvolucao {
  if (e.aulasNecessarias === null) {
    return {
      temMeta: false,
      proximaFaixa: e.proximaFaixa,
      aulas: aulasTexto(e.aulasFeitas),
      situacao: null,
      pronto: false,
      percentual: 0,
    };
  }

  const faixa = e.proximaFaixa ?? "próxima faixa";
  const faltam = Math.max(0, e.aulasNecessarias - e.aulasFeitas);
  let situacao: string;
  if (e.pronto) {
    situacao = `Pronto para a avaliação da faixa ${faixa}. Fale com o professor.`;
  } else if (faltam === 0) {
    situacao = "Aulas cumpridas. Falta completar o tempo mínimo na faixa atual.";
  } else {
    situacao = `${faltam === 1 ? "Falta" : "Faltam"} ${aulasTexto(faltam)} para a faixa ${faixa}.`;
  }

  return {
    temMeta: true,
    proximaFaixa: e.proximaFaixa,
    aulas: `${e.aulasFeitas} de ${e.aulasNecessarias} aulas`,
    situacao,
    pronto: e.pronto,
    percentual: e.percentual,
  };
}

export const MENSAGEM_SEM_GEOLOCALIZACAO =
  "Este aparelho ou navegador não oferece localização. Procure a recepção para registrar a presença.";

/** `GeolocationPositionError.code`: 1 = permissão negada, 2 = posição indisponível, 3 = tempo esgotado. */
export function mensagemErroGeolocalizacao(codigo: number | null | undefined): string {
  switch (codigo) {
    case 1:
      return "Permissão de localização negada. Libere o acesso à localização para este site nas configurações do navegador e tente de novo.";
    case 2:
      return "Localização indisponível. Ative o GPS do aparelho e tente de novo.";
    case 3:
      return "Demorou demais para obter a localização. Tente de novo em um lugar aberto.";
    default:
      return "Não foi possível obter a localização.";
  }
}
