/**
 * Períodos do painel da administração. Funções puras: recebem a data de hoje (Brasília, `YYYY-MM-DD`) e devolvem
 * o intervalo `[inicio, fim]` (inclusivo). O painel sempre abre no mês atual.
 */

export type TipoPeriodo = "mes" | "mes_anterior" | "ano" | "personalizado";

export interface Periodo {
  tipo: TipoPeriodo;
  /** Primeiro dia, `YYYY-MM-DD`. */
  inicio: string;
  /** Último dia (inclusive), `YYYY-MM-DD`. */
  fim: string;
  /** Texto para mostrar na tela, ex.: "Novembro de 2026". */
  rotulo: string;
}

const doisDigitos = (n: number) => String(n).padStart(2, "0");
const iso = (ano: number, mes: number, dia: number) => `${ano}-${doisDigitos(mes)}-${doisDigitos(dia)}`;
const ultimoDia = (ano: number, mes: number) => new Date(Date.UTC(ano, mes, 0)).getUTCDate();

const formatadorMes = new Intl.DateTimeFormat("pt-BR", { month: "long", year: "numeric", timeZone: "UTC" });

function nomeDoMes(ano: number, mes: number): string {
  const texto = formatadorMes.format(new Date(Date.UTC(ano, mes - 1, 1)));
  return texto.charAt(0).toUpperCase() + texto.slice(1);
}

function dataBR(d: string): string {
  const [a, m, dia] = d.split("-");
  return `${dia}/${m}/${a}`;
}

function partes(hoje: string): { ano: number; mes: number } {
  const [a, m] = hoje.split("-").map(Number);
  return { ano: a as number, mes: m as number };
}

export function periodoDoMes(hoje: string): Periodo {
  const { ano, mes } = partes(hoje);
  return { tipo: "mes", inicio: iso(ano, mes, 1), fim: iso(ano, mes, ultimoDia(ano, mes)), rotulo: nomeDoMes(ano, mes) };
}

export function periodoDoMesAnterior(hoje: string): Periodo {
  const { ano, mes } = partes(hoje);
  const a = mes === 1 ? ano - 1 : ano;
  const m = mes === 1 ? 12 : mes - 1;
  return { tipo: "mes_anterior", inicio: iso(a, m, 1), fim: iso(a, m, ultimoDia(a, m)), rotulo: nomeDoMes(a, m) };
}

export function periodoDoAno(hoje: string): Periodo {
  const { ano } = partes(hoje);
  return { tipo: "ano", inicio: iso(ano, 1, 1), fim: iso(ano, 12, 31), rotulo: `Ano de ${ano}` };
}

const FORMATO_DATA = /^\d{4}-\d{2}-\d{2}$/;

/** Período escolhido à mão. Devolve `null` se as datas forem inválidas ou o início for depois do fim. */
export function periodoPersonalizado(inicio: string, fim: string): Periodo | null {
  if (!FORMATO_DATA.test(inicio) || !FORMATO_DATA.test(fim)) return null;
  if (Number.isNaN(Date.parse(`${inicio}T12:00:00Z`)) || Number.isNaN(Date.parse(`${fim}T12:00:00Z`))) return null;
  if (inicio > fim) return null;
  return { tipo: "personalizado", inicio, fim, rotulo: `${dataBR(inicio)} a ${dataBR(fim)}` };
}

export function periodoDe(tipo: Exclude<TipoPeriodo, "personalizado">, hoje: string): Periodo {
  switch (tipo) {
    case "mes":
      return periodoDoMes(hoje);
    case "mes_anterior":
      return periodoDoMesAnterior(hoje);
    case "ano":
      return periodoDoAno(hoje);
  }
}

export function incluiHoje(p: Pick<Periodo, "inicio" | "fim">, hoje: string): boolean {
  return hoje >= p.inicio && hoje <= p.fim;
}

/** Título do cartão de previsão conforme o período. */
export function rotuloPrevisao(tipo: TipoPeriodo): string {
  switch (tipo) {
    case "mes":
    case "mes_anterior":
      return "Previsão do mês";
    case "ano":
      return "Previsão do ano";
    case "personalizado":
      return "Previsão do período";
  }
}

/** Título do cartão de presenças conforme o período. */
export function rotuloPresencas(tipo: TipoPeriodo): string {
  switch (tipo) {
    case "mes":
    case "mes_anterior":
      return "Presenças no mês";
    case "ano":
      return "Presenças no ano";
    case "personalizado":
      return "Presenças no período";
  }
}
