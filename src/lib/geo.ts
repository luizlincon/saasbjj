/**
 * Geolocalização do check-in pelo celular. Funções puras: o servidor decide, nunca o cliente.
 */

export interface Coordenada {
  latitude: number;
  longitude: number;
}

export interface PontoGeo extends Coordenada {
  /** Precisão horizontal reportada pelo aparelho, em metros (`coords.accuracy`). */
  precisaoM: number;
}

export interface AcademiaGeo extends Coordenada {
  raioM: number;
}

/** GPS pior que isso não prova presença (o aparelho pode estar "chutando" por Wi-Fi ou antena). */
export const PRECISAO_MAXIMA_M = 100;

const RAIO_TERRA_M = 6_371_008.8;
const rad = (graus: number) => (graus * Math.PI) / 180;

/** Distância em metros entre dois pontos (fórmula de haversine). */
export function distanciaMetros(a: Coordenada, b: Coordenada): number {
  const dLat = rad(b.latitude - a.latitude);
  const dLng = rad(b.longitude - a.longitude);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(rad(a.latitude)) * Math.cos(rad(b.latitude)) * Math.sin(dLng / 2) ** 2;
  return 2 * RAIO_TERRA_M * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** Latitude em [-90, 90] e longitude em [-180, 180]; NaN e infinito não valem. */
export function coordenadaValida(c: Coordenada): boolean {
  return (
    Number.isFinite(c.latitude) &&
    Number.isFinite(c.longitude) &&
    Math.abs(c.latitude) <= 90 &&
    Math.abs(c.longitude) <= 180
  );
}

export type MotivoRecusaGeo =
  "sem_configuracao" | "coordenadas_invalidas" | "precisao_ruim" | "fora_do_raio";

export type ResultadoGeo =
  { ok: true; distanciaM: number } | { ok: false; motivo: MotivoRecusaGeo };

/**
 * Ordem: configuração da academia → coordenadas do ponto → precisão → distância. O raio vale com `<=`
 * (exatamente no limite ainda é dentro). Academia com coordenada ou raio inválido conta como sem configuração.
 */
export function avaliarCheckinGeo(entrada: {
  academia: AcademiaGeo | null;
  ponto: PontoGeo;
}): ResultadoGeo {
  const { academia, ponto } = entrada;
  if (
    !academia ||
    !coordenadaValida(academia) ||
    !Number.isFinite(academia.raioM) ||
    academia.raioM <= 0
  ) {
    return { ok: false, motivo: "sem_configuracao" };
  }
  if (!coordenadaValida(ponto)) return { ok: false, motivo: "coordenadas_invalidas" };
  if (
    !Number.isFinite(ponto.precisaoM) ||
    ponto.precisaoM < 0 ||
    ponto.precisaoM > PRECISAO_MAXIMA_M
  ) {
    return { ok: false, motivo: "precisao_ruim" };
  }
  const distanciaM = distanciaMetros(academia, ponto);
  if (distanciaM > academia.raioM) return { ok: false, motivo: "fora_do_raio" };
  return { ok: true, distanciaM };
}
