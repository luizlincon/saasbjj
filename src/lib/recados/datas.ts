import { brtParts } from "@/lib/brt";

/**
 * Campos `datetime-local` não têm fuso. O portal trabalha sempre em Brasília (sem horário de verão desde 2019),
 * então o valor do campo é lido como UTC-3 independentemente do fuso do navegador.
 */
const PADRAO = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2}))?$/;

export function dataHoraLocalParaIso(valor: string): string | null {
  const m = PADRAO.exec(valor);
  if (!m) return null;
  const [, ano, mes, dia, hora, min, seg = "00"] = m;
  const t = Date.parse(`${ano}-${mes}-${dia}T${hora}:${min}:${seg}-03:00`);
  return Number.isNaN(t) ? null : new Date(t).toISOString();
}

/** Instante → valor de `datetime-local` em Brasília (`YYYY-MM-DDTHH:mm`). */
export function isoParaDataHoraLocal(iso: string | Date): string {
  const { todayISO, minutes } = brtParts(typeof iso === "string" ? new Date(iso) : iso);
  const hh = String(Math.floor(minutes / 60)).padStart(2, "0");
  const mm = String(minutes % 60).padStart(2, "0");
  return `${todayISO}T${hh}:${mm}`;
}
