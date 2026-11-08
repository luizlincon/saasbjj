import { diasEntre } from "@/lib/mensalidades";

/** Dias entre duas datas `YYYY-MM-DD` (para o tempo que a matrícula ficou travada). Nunca negativo. */
export function diasTravada(desdeISO: string, ateISO: string): number {
  return Math.max(0, diasEntre(desdeISO, ateISO));
}
