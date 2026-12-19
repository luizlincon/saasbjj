/**
 * "Minha Evolução" do FlowFight Quest (Fase 8). Funções puras: o servidor entrega as datas de presença do aluno e a meta que ele escolheu,
 * e aqui só se faz a conta. Datas são `YYYY-MM-DD` (calendário de Brasília, ver `brt.ts`).
 *
 * A meta individual é só para ACOMPANHAR: ela não dá ponto, não entra na pontuação do ranking e não muda a posição de ninguém.
 */
import { META_MENSAL } from "@/lib/ranking";

export const META_MINIMA = 1;
export const META_MAXIMA = 31;
/** Sugestão para quem ainda não escolheu: a mesma meta do bônus mensal do ranking. */
export const META_SUGERIDA = META_MENSAL;
/** Quantos meses (contando o atual) entram no histórico. */
export const MESES_NO_HISTORICO = 6;

const ehData = (iso: string) =>
  /^\d{4}-\d{2}-\d{2}$/.test(iso) && !Number.isNaN(Date.parse(`${iso}T00:00:00Z`));

/** Meta válida: inteiro entre 1 e 31. Qualquer outra coisa vira `null` (sem meta). */
export function metaValida(valor: unknown): number | null {
  const n = typeof valor === "number" ? valor : Number.NaN;
  return Number.isInteger(n) && n >= META_MINIMA && n <= META_MAXIMA ? n : null;
}

/** `YYYY-MM` do mês anterior (cruza o ano). */
export function mesAnterior(mes: string): string {
  const [a, m] = mes.split("-").map(Number) as [number, number];
  return m === 1 ? `${a - 1}-12` : `${a}-${String(m - 1).padStart(2, "0")}`;
}

export type Tendencia = "subindo" | "estavel" | "descendo";

export interface EvolucaoDoAluno {
  /** Mês de referência, `YYYY-MM`. */
  mes: string;
  presencasNoMes: number;
  /** A meta que o aluno escolheu; `null` se ainda não escolheu. */
  meta: number | null;
  metaSugerida: number;
  /** 0..100; `null` sem meta. */
  percentualDaMeta: number | null;
  /** Presenças que faltam para a meta no mês; `null` sem meta. */
  faltamParaMeta: number | null;
  /** Presenças do mês anterior até o MESMO dia do mês (comparação justa no meio do mês). */
  mesAnteriorAteHoje: number;
  mesAnteriorTotal: number;
  /** Este mês menos o mês anterior até o mesmo dia. */
  diferenca: number;
  tendencia: Tendencia;
  /** Do mais antigo para o atual; meses sem treino aparecem com 0. */
  historico: Array<{ mes: string; presencas: number }>;
  /** O mês com mais presenças de todos os tempos (o mais recente, se houver empate); `null` sem presenças. */
  melhorMes: { mes: string; presencas: number } | null;
}

export function calcularEvolucao(
  datas: readonly string[],
  hojeISO: string,
  meta: number | null,
): EvolucaoDoAluno {
  const dias = [...new Set(datas.filter(ehData))].sort();
  const mes = hojeISO.slice(0, 7);
  const diaDeHoje = Number(hojeISO.slice(8, 10));
  const anterior = mesAnterior(mes);

  const porMes = new Map<string, number>();
  for (const d of dias) porMes.set(d.slice(0, 7), (porMes.get(d.slice(0, 7)) ?? 0) + 1);

  const presencasNoMes = porMes.get(mes) ?? 0;
  const mesAnteriorAteHoje = dias.filter(
    (d) => d.startsWith(anterior) && Number(d.slice(8, 10)) <= diaDeHoje,
  ).length;
  const diferenca = presencasNoMes - mesAnteriorAteHoje;

  const historico: EvolucaoDoAluno["historico"] = [];
  let m = mes;
  for (let i = 0; i < MESES_NO_HISTORICO; i += 1) {
    historico.unshift({ mes: m, presencas: porMes.get(m) ?? 0 });
    m = mesAnterior(m);
  }

  let melhor: EvolucaoDoAluno["melhorMes"] = null;
  for (const [mm, n] of [...porMes.entries()].sort((a, b) => a[0].localeCompare(b[0]))) {
    if (!melhor || n >= melhor.presencas) melhor = { mes: mm, presencas: n };
  }

  const metaOk = metaValida(meta);
  return {
    mes,
    presencasNoMes,
    meta: metaOk,
    metaSugerida: META_SUGERIDA,
    percentualDaMeta:
      metaOk === null ? null : Math.min(100, Math.floor((presencasNoMes / metaOk) * 100)),
    faltamParaMeta: metaOk === null ? null : Math.max(0, metaOk - presencasNoMes),
    mesAnteriorAteHoje,
    mesAnteriorTotal: porMes.get(anterior) ?? 0,
    diferenca,
    tendencia: diferenca > 0 ? "subindo" : diferenca < 0 ? "descendo" : "estavel",
    historico,
    melhorMes: melhor,
  };
}
