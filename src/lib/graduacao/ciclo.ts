import { GRAU_MAXIMO, type Belt } from "@/lib/checkmat";
import { mesesCompletosEntre, proximaFaixa } from "@/lib/frequencia/evolucao";

/**
 * Ciclo de graduação da Progressive (Checkmat Quest, Fase 4). Funções puras: quem consulta o banco entrega a data de início
 * do ciclo e as presenças, e aqui só se faz a conta. Datas são `YYYY-MM-DD` (calendário de Brasília, ver `brt.ts`).
 *
 * Regra da academia: a cada ciclo de 4 meses o aluno pode receber 1 grau; cada faixa tem 4 graus. Depois do 4º grau, mais um ciclo
 * de 4 meses leva à avaliação da próxima faixa. O fim do ciclo NUNCA gradua ninguém: só marca "pronto para avaliar". Quem confirma
 * grau e faixa é o professor autorizado (ver `confirmarGraduacao` em `graduacao-quest.server.ts`).
 */

/** Duração padrão do ciclo, em meses (a administração pode mudar em `quest_parametros`). */
export const MESES_POR_CICLO = 4;

export type MarcoDoCiclo = "proximo_grau" | "avaliacao_faixa" | "faixa_final";

export interface EntradaCiclo {
  belt: Belt;
  degree: number;
  /** Aluno de até 15 anos: só muda o destino da Branca. */
  infantil: boolean;
  /** Dia em que o ciclo atual começou: última graduação (grau ou faixa) ou, sem nenhuma, o início da matrícula. */
  inicioISO: string;
  hojeISO: string;
  /** Presenças (dias distintos) desde `inicioISO`. Só informativo: não há meta de presenças. */
  presencasNoCiclo: number;
  /** Duração do ciclo em meses; sem informar, vale o padrão (4). */
  mesesPorCiclo?: number | undefined;
}

export interface CicloDeGraduacao {
  marco: MarcoDoCiclo;
  /** Grau que o aluno pode receber ao fim do ciclo (`proximo_grau`); `null` nos outros marcos. */
  grauAlvo: number | null;
  /** Faixa avaliada ao fim do ciclo (`avaliacao_faixa`); `null` nos outros marcos. */
  faixaAlvo: Belt | null;
  /** Graus que faltam para completar os 4 da faixa. */
  grausRestantes: number;
  inicioISO: string;
  /** Dia em que o ciclo fecha (início + 4 meses, sem passar do último dia do mês). */
  fimISO: string;
  /** Dias até o fim do ciclo; 0 quando já fechou. */
  diasRestantes: number;
  mesesDecorridos: number;
  /** 0..100; só chega a 100 quando o ciclo fechou. */
  percentual: number;
  cicloCompleto: boolean;
  /** Ciclo fechado e há o que avaliar (grau ou faixa). Não é aprovação: o professor decide. */
  prontoParaAvaliar: boolean;
  presencasNoCiclo: number;
  /** Duração do ciclo em meses (a mesma que vale para o fim e para os textos da tela). */
  mesesPorCiclo: number;
}

const DIA_MS = 86_400_000;

function partes(iso: string): [number, number, number] {
  const [a, m, d] = iso.split("-").map(Number) as [number, number, number];
  return [a, m, d];
}

const paraISO = (a: number, m: number, d: number) =>
  `${String(a).padStart(4, "0")}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;

const diasDoMes = (ano: number, mes: number) => new Date(Date.UTC(ano, mes, 0)).getUTCDate();

/** Soma meses de calendário a uma data; se o dia não existe no mês de chegada (31/10 + 4), usa o último dia dele. */
export function adicionarMeses(iso: string, meses: number): string {
  const [a, m, d] = partes(iso);
  const total = a * 12 + (m - 1) + meses;
  const ano = Math.floor(total / 12);
  const mes = (total % 12) + 1;
  return paraISO(ano, mes, Math.min(d, diasDoMes(ano, mes)));
}

const emDias = (iso: string) => {
  const [a, m, d] = partes(iso);
  return Date.UTC(a, m - 1, d) / DIA_MS;
};

export function calcularCiclo(e: EntradaCiclo): CicloDeGraduacao {
  const grau = Math.min(GRAU_MAXIMO, Math.max(0, Math.floor(e.degree)));
  const grausRestantes = GRAU_MAXIMO - grau;
  const proxima = proximaFaixa(e.belt, e.infantil);
  const presencasNoCiclo = Math.max(0, Math.floor(e.presencasNoCiclo));

  const mesesPorCiclo = e.mesesPorCiclo && Number.isInteger(e.mesesPorCiclo) && e.mesesPorCiclo >= 1 ? e.mesesPorCiclo : MESES_POR_CICLO;
  const fimISO = adicionarMeses(e.inicioISO, mesesPorCiclo);
  const total = Math.max(1, emDias(fimISO) - emDias(e.inicioISO));
  const decorridos = Math.min(total, Math.max(0, emDias(e.hojeISO) - emDias(e.inicioISO)));
  const diasRestantes = Math.max(0, emDias(fimISO) - emDias(e.hojeISO));
  const cicloCompleto = e.hojeISO >= fimISO;
  const mesesDecorridos = mesesCompletosEntre(e.inicioISO, e.hojeISO);

  // Faixa final (preta, e as antigas coral/vermelha): não segue o ciclo de 4 meses nem tem avaliação de faixa.
  let marco: MarcoDoCiclo;
  if (!proxima) marco = "faixa_final";
  else marco = grau < GRAU_MAXIMO ? "proximo_grau" : "avaliacao_faixa";

  if (marco === "faixa_final") {
    return {
      marco,
      grauAlvo: null,
      faixaAlvo: null,
      grausRestantes: 0,
      inicioISO: e.inicioISO,
      fimISO,
      diasRestantes: 0,
      mesesDecorridos,
      percentual: 0,
      cicloCompleto: false,
      prontoParaAvaliar: false,
      presencasNoCiclo,
      mesesPorCiclo,
    };
  }

  return {
    marco,
    grauAlvo: marco === "proximo_grau" ? grau + 1 : null,
    faixaAlvo: marco === "avaliacao_faixa" ? proxima : null,
    grausRestantes,
    inicioISO: e.inicioISO,
    fimISO,
    diasRestantes,
    mesesDecorridos,
    percentual: cicloCompleto ? 100 : Math.min(99, Math.round((decorridos / total) * 100)),
    cicloCompleto,
    prontoParaAvaliar: cicloCompleto,
    presencasNoCiclo,
    mesesPorCiclo,
  };
}
