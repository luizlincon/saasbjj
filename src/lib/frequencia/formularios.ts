/** Leitura e validação dos campos de texto das telas administrativas (geolocalização e regras de faixa). */

export type Leitura<T> = { ok: true; valor: T } | { ok: false; erro: string };

/** Número decimal com ponto ou vírgula; vazio → `null`; qualquer outra coisa (`abc`, `NaN`, `1e3`) → `undefined`. */
function numeroDoCampo(texto: string): number | null | undefined {
  const t = texto.trim().replace(",", ".");
  if (t === "") return null;
  if (!/^-?\d+(\.\d+)?$/.test(t)) return undefined;
  return Number(t);
}

const seisCasas = (n: number) => Math.round(n * 1e6) / 1e6;

export const RAIO_MIN_M = 20;
export const RAIO_MAX_M = 2000;

export interface ConfigGeo {
  latitude: number | null;
  longitude: number | null;
  geo_radius_m: number;
}

export function lerConfigGeo(campos: {
  latitude: string;
  longitude: string;
  raio: string;
}): Leitura<ConfigGeo> {
  const raio = numeroDoCampo(campos.raio);
  if (
    raio === null ||
    raio === undefined ||
    !Number.isInteger(raio) ||
    raio < RAIO_MIN_M ||
    raio > RAIO_MAX_M
  ) {
    return {
      ok: false,
      erro: `O raio deve ser um número inteiro de ${RAIO_MIN_M} a ${RAIO_MAX_M} metros.`,
    };
  }

  const lat = numeroDoCampo(campos.latitude);
  const lng = numeroDoCampo(campos.longitude);
  if (lat === undefined || lng === undefined) {
    return { ok: false, erro: "Latitude e longitude devem ser números (ex.: -23,550520)." };
  }
  if (lat === null && lng === null) {
    return { ok: true, valor: { latitude: null, longitude: null, geo_radius_m: raio } };
  }
  if (lat === null || lng === null) {
    return { ok: false, erro: "Informe latitude e longitude juntas, ou deixe as duas vazias." };
  }
  if (Math.abs(lat) > 90) return { ok: false, erro: "A latitude deve estar entre -90 e 90." };
  if (Math.abs(lng) > 180) return { ok: false, erro: "A longitude deve estar entre -180 e 180." };

  return {
    ok: true,
    valor: { latitude: seisCasas(lat), longitude: seisCasas(lng), geo_radius_m: raio },
  };
}

export interface ValorRegra {
  aulas_para_proxima: number;
  meses_minimos: number;
}

const inteiroNaoNegativo = (texto: string): number | null => {
  const n = numeroDoCampo(texto);
  return n !== null && n !== undefined && Number.isInteger(n) && n >= 0 && n <= 9999 ? n : null;
};

export function lerRegraGraduacao(campos: { aulas: string; meses: string }): Leitura<ValorRegra> {
  const aulas = inteiroNaoNegativo(campos.aulas);
  const meses = inteiroNaoNegativo(campos.meses);
  if (aulas === null || meses === null) {
    return { ok: false, erro: "Aulas e meses devem ser números inteiros, zero ou mais." };
  }
  return { ok: true, valor: { aulas_para_proxima: aulas, meses_minimos: meses } };
}
