import type { SupabaseClient } from "@supabase/supabase-js";
import type { CanalEnvio } from "@/lib/avisos/tipos";
import { gerarAvisosAusencia } from "./ausencia.server";
import { enviarPendentes, type ResumoEnvio } from "./enviar.server";
import { gerarAvisos } from "./gerar.server";
import { gerarMensalidades, type AsaasMensalidades, type ResumoMensalidades } from "../mensalidades/gerar.server";

export interface ProcessarAvisosDeps {
  supabase: SupabaseClient;
  whatsapp: CanalEnvio | null;
  email: CanalEnvio | null;
  agora?: Date | undefined;
  /** Cliente do Asaas para gerar as mensalidades do 2º mês em diante. `null`/ausente = a fase é pulada. */
  asaas?: AsaasMensalidades | null | undefined;
}

/**
 * Um ciclo da régua: gera os avisos de cobrança devidos, envia os pendentes e gera os avisos de ausência. As fases
 * são independentes: erro na geração (consulta, relação, modelo) não pode parar o envio do que já está na fila, e
 * vice-versa. Se qualquer fase falhar, o ciclo roda todas e só então lança, para o timer registrar a falha.
 *
 * A ausência vem por último e só trabalha das 08:00 às 09:00 de Brasília; o que ela enfileira sai no ciclo seguinte.
 */
export async function processarAvisos(deps: ProcessarAvisosDeps): Promise<{
  gerados: { criados: number };
  envio: ResumoEnvio;
  ausencia: { criados: number };
  /** Só presente quando há cliente do Asaas configurado. */
  mensalidades?: ResumoMensalidades;
}> {
  const falhas: string[] = [];

  // Primeiro as mensalidades: a cobrança nova precisa existir antes da régua olhar os vencimentos.
  let mensalidades: ResumoMensalidades | undefined;
  if (deps.asaas) {
    try {
      mensalidades = await gerarMensalidades({ supabase: deps.supabase, asaas: deps.asaas, agora: deps.agora });
    } catch (erro) {
      console.error("[mensalidades] falha na geração:", erro);
      falhas.push("mensalidades");
    }
  }

  let gerados = { criados: 0 };
  try {
    gerados = await gerarAvisos({ supabase: deps.supabase, agora: deps.agora });
  } catch (erro) {
    console.error("[avisos] falha na geração:", erro);
    falhas.push("geração");
  }

  let envio: ResumoEnvio = { enviadas: 0, falhas: 0, adiadas: 0, expiradas: 0, canceladas: 0 };
  try {
    envio = await enviarPendentes({
      supabase: deps.supabase,
      whatsapp: deps.whatsapp,
      email: deps.email,
      agora: deps.agora,
    });
  } catch (erro) {
    console.error("[avisos] falha no envio:", erro);
    falhas.push("envio");
  }

  let ausencia = { criados: 0 };
  try {
    ausencia = await gerarAvisosAusencia({ supabase: deps.supabase, agora: deps.agora });
  } catch (erro) {
    console.error("[avisos] falha na ausência:", erro);
    falhas.push("ausência");
  }

  if (falhas.length > 0)
    throw new Error(`ciclo de avisos com falha na(s) fase(s): ${falhas.join(", ")}`);
  return { gerados, envio, ausencia, ...(mensalidades ? { mensalidades } : {}) };
}
