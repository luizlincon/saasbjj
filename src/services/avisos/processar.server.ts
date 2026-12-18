import type { SupabaseClient } from "@supabase/supabase-js";
import type { CanalEnvio } from "@/lib/avisos/tipos";
import { gerarAvisosAusencia } from "./ausencia.server";
import { enviarPendentes, type ResumoEnvio } from "./enviar.server";
import { gerarAvisos } from "./gerar.server";
import { brtParts } from "@/lib/brt";
import { cobrarParcelasDevidas, marcarVencidas, type AsaasConsorcio, type ResumoCobranca } from "../consorcio/financeiro.server";
import { conciliarCobrancas, ehHoraDeConciliar, type AsaasConciliacao, type ResumoConciliacao } from "../conciliacao.server";
import { registrarAtrasoDaCobranca } from "../atraso-cobranca.server";
import { gerarDesafiosEAvisar } from "../quest-desafios.server";
import { capturarLeadsDeCadastro, type ResumoLeads } from "../leads.server";
import { gerarMensalidades, type AsaasMensalidades, type ResumoMensalidades } from "../mensalidades/gerar.server";

export interface ProcessarAvisosDeps {
  supabase: SupabaseClient;
  whatsapp: CanalEnvio | null;
  email: CanalEnvio | null;
  agora?: Date | undefined;
  /** Cliente do Asaas para gerar as mensalidades do 2º mês em diante. `null`/ausente = a fase é pulada. */
  asaas?: AsaasMensalidades | null | undefined;
  /** Cliente do Asaas para as parcelas do Clube do Kimono (separadas das mensalidades). `null`/ausente = a fase é pulada. */
  consorcio?: AsaasConsorcio | null | undefined;
  camposAtrasoConsorcio?: (() => Promise<{ fine?: { value: number }; interest?: { value: number } }>) | undefined;
  /** Liga a fase de leads (matrícula preenchida e não paga). Desligada por padrão. */
  capturarLeads?: boolean | undefined;
  /** Conciliação horária com o Asaas (rede de segurança do webhook). `null`/ausente = a fase é pulada. */
  conciliacao?: { asaas: AsaasConciliacao; ativar: (chargeId: string) => Promise<void> } | null | undefined;
  /** Baixa imediata da mensalidade aprovada no cartão salvo (não espera o webhook). */
  aoPagarNoCartao?: ((chargeId: string) => Promise<void>) | undefined;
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
  quest: { gerados: number; avisados: number };
  /** Só presente quando há cliente do Asaas configurado. */
  mensalidades?: ResumoMensalidades;
  /** Só presente quando há cliente do Asaas para o consórcio. */
  consorcio?: ResumoCobranca & { vencidas: number };
  leads?: ResumoLeads;
  /** Só presente quando a conciliação rodou neste ciclo (1 vez por hora). */
  conciliacao?: ResumoConciliacao;
}> {
  const falhas: string[] = [];

  // Primeiro as mensalidades: a cobrança nova precisa existir antes da régua olhar os vencimentos.
  let mensalidades: ResumoMensalidades | undefined;
  if (deps.asaas) {
    try {
      mensalidades = await gerarMensalidades({ supabase: deps.supabase, asaas: deps.asaas, agora: deps.agora, aoPagarNoCartao: deps.aoPagarNoCartao });
    } catch (erro) {
      console.error("[mensalidades] falha na geração:", erro);
      falhas.push("mensalidades");
    }
  }

  // Conciliação com o Asaas (1x por hora): corrige baixa/atraso que o webhook não entregou. Antes da régua, que lê o resultado.
  let conciliacao: ResumoConciliacao | undefined;
  if (deps.conciliacao && ehHoraDeConciliar(deps.agora ?? new Date())) {
    try {
      conciliacao = await conciliarCobrancas({
        supabase: deps.supabase,
        asaas: deps.conciliacao.asaas,
        ativar: deps.conciliacao.ativar,
        registrarAtraso: (c) => registrarAtrasoDaCobranca(deps.supabase, c, deps.agora),
        agora: deps.agora,
      });
    } catch (erro) {
      console.error("[conciliacao] falha:", erro);
      falhas.push("conciliação");
    }
  }

  // Clube do Kimono: parcelas próprias, nunca misturadas com as mensalidades (falha aqui não para o resto).
  let consorcio: (ResumoCobranca & { vencidas: number }) | undefined;
  if (deps.consorcio) {
    try {
      const hoje = brtParts(deps.agora ?? new Date()).todayISO;
      const vencidas = await marcarVencidas({ supabase: deps.supabase }, hoje);
      const cobradas = await cobrarParcelasDevidas(
        { supabase: deps.supabase, asaas: deps.consorcio, ...(deps.camposAtrasoConsorcio ? { camposAtraso: deps.camposAtrasoConsorcio } : {}) },
        { hoje },
      );
      consorcio = { ...cobradas, vencidas };
    } catch (erro) {
      console.error("[consorcio] falha na cobrança das parcelas:", erro);
      falhas.push("consórcio");
    }
  }

  // Leads: matrícula preenchida e não paga entra em Oportunidades; quem pagou sai. Falha aqui não para o resto.
  let leads: ResumoLeads | undefined;
  if (deps.capturarLeads) {
    try {
      leads = await capturarLeadsDeCadastro({ supabase: deps.supabase, agora: deps.agora });
    } catch (erro) {
      console.error("[leads] falha na captura:", erro);
      falhas.push("leads");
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
      asaas: deps.conciliacao?.asaas ?? null,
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

  // FlowFight Quest: desafio Kids do dia + aviso aos responsáveis (nos dias programados). Falha aqui não para o resto.
  let quest = { gerados: 0, avisados: 0 };
  try {
    quest = await gerarDesafiosEAvisar({ supabase: deps.supabase, agora: deps.agora });
  } catch (erro) {
    console.error("[quest] falha nos desafios do dia:", erro);
    falhas.push("quest");
  }

  if (falhas.length > 0)
    throw new Error(`ciclo de avisos com falha na(s) fase(s): ${falhas.join(", ")}`);
  return { gerados, envio, ausencia, quest, ...(mensalidades ? { mensalidades } : {}), ...(consorcio ? { consorcio } : {}), ...(leads ? { leads } : {}), ...(conciliacao ? { conciliacao } : {}) };
}
