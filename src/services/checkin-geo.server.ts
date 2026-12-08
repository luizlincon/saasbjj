import type { SupabaseClient } from "@supabase/supabase-js";
import { avaliarCheckinGeo, type MotivoRecusaGeo, type PontoGeo } from "@/lib/geo";
import { avisarProfessoresPendencia } from "./avisos/avisar-professores.server";
import { registrarPresencaFacial, type StatusPresenca } from "./facial-attendance.server";

/**
 * Check-in pelo celular. O GPS só decide se o aluno está na academia (distância e precisão); quem decide
 * turma, horário, limite semanal, duplicidade e pendência financeira é a mesma regra da biometria
 * (`registrarPresencaFacial`, com `origem: "geo"`).
 */

export interface CheckinGeoDeps {
  /** Cliente com acesso a `academy_settings` e à fila de avisos (service role no servidor). */
  supabase: SupabaseClient;
  studentId: string;
  ponto: PontoGeo;
  now?: Date | undefined;
}

export type ResultadoCheckinGeo =
  | { aceito: false; motivo: MotivoRecusaGeo }
  | { aceito: true; status: StatusPresenca; turma: string | null };

/** NUMERIC pode chegar como número ou texto; `null`/vazio continua `null` (e não vira 0,0 no mapa). */
function numeroOuNulo(valor: unknown): number | null {
  if (valor === null || valor === undefined || valor === "") return null;
  const n = Number(valor);
  return Number.isFinite(n) ? n : null;
}

export async function registrarCheckinGeo(deps: CheckinGeoDeps): Promise<ResultadoCheckinGeo> {
  const { supabase, studentId } = deps;
  const now = deps.now ?? new Date();

  const { data: config, error } = await supabase
    .from("academy_settings")
    .select("latitude, longitude, geo_radius_m")
    .maybeSingle();
  if (error) throw error;

  const latitude = numeroOuNulo(config?.latitude);
  const longitude = numeroOuNulo(config?.longitude);
  const raioM = numeroOuNulo(config?.geo_radius_m);
  const academia =
    latitude !== null && longitude !== null && raioM !== null
      ? { latitude, longitude, raioM }
      : null;

  const avaliacao = avaliarCheckinGeo({ academia, ponto: deps.ponto });
  if (!avaliacao.ok) return { aceito: false, motivo: avaliacao.motivo };

  const resultado = await registrarPresencaFacial({ studentId, origem: "geo", now });

  // Rastro para a equipe entender "apareceu procure a recepção" sem adivinhar: o motivo fica só no log do servidor (nunca na tela do aluno).
  const NORMAIS = ["PRESENCA_REGISTRADA", "PRESENCA_COM_PENDENCIA", "ALREADY_PRESENT"];
  if (!NORMAIS.includes(resultado.status)) console.warn(`[checkin-geo] recusado: aluno=${studentId} motivo=${resultado.status} turma=${resultado.turma ?? "-"}`);

  if (resultado.status === "PRESENCA_COM_PENDENCIA") {
    try {
      await avisarProfessoresPendencia({
        supabase,
        studentId,
        turmaId: resultado.turmaId,
        agora: now,
      });
    } catch (erroAviso) {
      console.error("[checkin-geo] falha ao avisar os professores:", erroAviso);
    }
  }

  return { aceito: true, status: resultado.status, turma: resultado.turma };
}
