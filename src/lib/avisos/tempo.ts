import { brtParts } from "@/lib/brt";
import type { TipoAviso } from "./tipos";

/**
 * Brasília é UTC-3 fixo: o Brasil não tem horário de verão desde 2019. Se isso mudar, trocar este
 * deslocamento por cálculo via `Intl` (como `brtParts`).
 */
const BRT_UTC_OFFSET_H = 3;

const HORA_MS = 3_600_000;
const DIA_MS = 24 * HORA_MS;

const ABRE_MIN = 8 * 60;
const FECHA_MIN = 20 * 60;

/** Janela de envio: 08:00 inclusive até 20:00 exclusive, no calendário de Brasília. */
export function dentroDaJanela(now: Date): boolean {
  const { minutes } = brtParts(now);
  return minutes >= ABRE_MIN && minutes < FECHA_MIN;
}

/** Meia-noite (início do dia) de Brasília do dia civil de `now`, em milissegundos UTC. */
function meiaNoiteBrt(now: Date): number {
  const [ano, mes, dia] = brtParts(now).todayISO.split("-").map(Number) as [number, number, number];
  return Date.UTC(ano, mes - 1, dia) + BRT_UTC_OFFSET_H * HORA_MS;
}

/** O próprio instante se já está na janela; senão, a próxima 08:00 de Brasília. */
export function proximaAbertura(now: Date): Date {
  if (dentroDaJanela(now)) return now;
  const abre = meiaNoiteBrt(now) + ABRE_MIN * 60_000;
  // Antes das 08:00 abre hoje; depois das 20:00 abre amanhã.
  return new Date(brtParts(now).minutes < ABRE_MIN ? abre : abre + DIA_MS);
}

/**
 * Lembrete e vencimento valem até as 20:00 do dia em que foram gerados (o fim da janela de envio); atraso e aviso ao
 * professor, 24 h. Avisos expirados nunca saem, e é isso que evita enviar tudo de uma vez quando um provedor é ligado.
 */
export function calcularExpiracao(tipo: TipoAviso, agora: Date): Date {
  // Lembrete e vencimento falam de uma data ("vence amanhã" / "vence hoje"): depois do dia, o texto fica errado
  // ("vence amanhã" chegando no próprio vencimento), então não saem mais.
  if (tipo === "lembrete_vespera" || tipo === "vencimento") {
    return new Date(meiaNoiteBrt(agora) + FECHA_MIN * 60_000);
  }
  return new Date(agora.getTime() + DIA_MS);
}
