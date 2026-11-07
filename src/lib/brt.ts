const FUSO = "America/Sao_Paulo";

const formatador = new Intl.DateTimeFormat("en-CA", {
  timeZone: FUSO,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

const DIA_MS = 86_400_000;

export interface BrtParts {
  /** Data civil em Brasília, `YYYY-MM-DD`. */
  todayISO: string;
  /** Dia da semana em Brasília, padrão JS: 0 = domingo. */
  weekday: number;
  /** Segunda-feira da semana (segunda a domingo) em Brasília, `YYYY-MM-DD`. */
  mondayISO: string;
  /** Minutos desde 00:00 em Brasília. */
  minutes: number;
}

/**
 * Decompõe um instante no calendário de Brasília, sem depender do fuso do servidor.
 * Domingo 22h em Brasília já é segunda 01h em UTC; o cálculo antigo (`new Date(toLocaleString)`) errava
 * a semana e o dia quando o servidor não estava em America/Sao_Paulo.
 */
export function brtParts(now: Date): BrtParts {
  const p: Record<string, string> = {};
  for (const parte of formatador.formatToParts(now)) p[parte.type] = parte.value;

  const ano = Number(p["year"]);
  const mes = Number(p["month"]);
  const dia = Number(p["day"]);
  const utcDoDia = Date.UTC(ano, mes - 1, dia);
  const weekday = new Date(utcDoDia).getUTCDay();
  const ateSegunda = weekday === 0 ? -6 : 1 - weekday;

  return {
    todayISO: `${p["year"]}-${p["month"]}-${p["day"]}`,
    weekday,
    mondayISO: new Date(utcDoDia + ateSegunda * DIA_MS).toISOString().slice(0, 10),
    minutes: Number(p["hour"]) * 60 + Number(p["minute"]),
  };
}
