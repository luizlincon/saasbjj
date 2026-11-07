import { brtParts } from "@/lib/brt";

/** Ausência que gera aviso: mais de 7 dias de calendário desde a última presença. */
export const DIAS_DE_AUSENCIA = 7;

/**
 * Teto: depois disso a pessoa provavelmente saiu e o aviso automático vira spam ("já faz 300 dias" para todo ex-aluno
 * com matrícula ainda ativa). Quem passou do teto é assunto da administração. Decisão do coordenador; ajustável aqui.
 */
export const DIAS_MAXIMOS_DE_AUSENCIA = 60;

const DIA_MS = 86_400_000;
const ABRE_MIN = 8 * 60;
const FECHA_MIN = 9 * 60;

const utc = (iso: string) => {
  const [a, m, d] = iso.split("-").map(Number) as [number, number, number];
  return Date.UTC(a, m - 1, d);
};

/** Dias de calendário de `deISO` até `ateISO` (negativo se `ate` for anterior). */
export function diasEntre(deISO: string, ateISO: string): number {
  return Math.round((utc(ateISO) - utc(deISO)) / DIA_MS);
}

export function dataMenosDias(iso: string, dias: number): string {
  return new Date(utc(iso) - dias * DIA_MS).toISOString().slice(0, 10);
}

/**
 * A varredura roda a cada 15 min, mas a checagem de ausência só vale das 08:00 às 09:00 de Brasília (inclusive
 * 08:00, exclusive 09:00): é idempotente e não precisa consultar o banco o dia todo.
 */
export function dentroDaJanelaDeAusencia(now: Date): boolean {
  const { minutes } = brtParts(now);
  return minutes >= ABRE_MIN && minutes < FECHA_MIN;
}
