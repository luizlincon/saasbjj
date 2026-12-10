import type { SupabaseClient } from "@supabase/supabase-js";
import { montarMensagem } from "@/lib/avisos/mensagem";
import { whatsappPermitido } from "@/lib/avisos/regua";
import { dentroDaJanela } from "@/lib/avisos/tempo";
import type { CanalEnvio, ResultadoEnvio } from "@/lib/avisos/tipos";
import { tiposDesligados } from "./chaves.server";

/** Espera antes de cada nova tentativa após falha transitória: 5 min, 30 min, 3 h. Depois da 4ª tentativa, `falhou`. */
export const ATRASOS_RETENTATIVA_MIN = [5, 30, 180];

const CANAIS_DE_ENVIO = ["whatsapp", "email"];
const TAMANHO_DO_LOTE = 50;
const TRAVADA_APOS_MS = 15 * 60_000;
const COBRANCA_ENCERRADA = ["pago", "cancelado", "estornado"];
const TIPOS_DE_COBRANCA = ["lembrete_vespera", "vencimento", "atraso"];
/** Situações do Asaas em que o dinheiro já foi (ou será) recebido: não se cobra de novo. */
const PAGO_NO_ASAAS = ["RECEIVED", "CONFIRMED", "RECEIVED_IN_CASH"];

interface LinhaFila {
  id: string;
  canal: "whatsapp" | "email";
  /** `gerarAvisos` grava `sem_destino` quando falta contato, mas um reenvio manual pode devolver uma linha sem destino à fila. */
  destino: string | null;
  assunto: string | null;
  texto: string;
  template_key: string;
  variaveis: Record<string, string>;
  charge_id: string | null;
  tentativas: number;
  tipo?: string | undefined;
}

export interface EnviarDeps {
  supabase: SupabaseClient;
  /** `null` = provedor desligado: as linhas ficam `pendente` até expirar. */
  whatsapp: CanalEnvio | null;
  email: CanalEnvio | null;
  agora?: Date | undefined;
  /** Opcional: confere no Asaas se a cobrança já foi paga antes de enviar o lembrete. */
  asaas?: { buscarPagamento(id: string): Promise<{ status?: string | null }> } | null | undefined;
}

export interface ResumoEnvio {
  enviadas: number;
  falhas: number;
  adiadas: number;
  expiradas: number;
  canceladas: number;
}

/**
 * Envia os avisos pendentes. Garantia "pelo menos uma vez": a linha é reservada (`enviando`) antes de chamar
 * o provedor; se o processo cair depois de enviar e antes de gravar, a reserva é desfeita após 15 min e o
 * aviso pode sair de novo. Preferível a deixar o cliente sem aviso.
 */
/** Avisos que saem mesmo fora das 08–20h (aula experimental do momento). */
const TIPOS_URGENTES = ["experimental_agendada", "experimental_professor", "experimental_lembrete", "experimental_lembrete_professor"];

export async function enviarPendentes(deps: EnviarDeps): Promise<ResumoEnvio> {
  const { supabase } = deps;
  const agora = deps.agora ?? new Date();
  const agoraISO = agora.toISOString();
  const resumo: ResumoEnvio = { enviadas: 0, falhas: 0, adiadas: 0, expiradas: 0, canceladas: 0 };

  // 1. Reservas esquecidas por um processo que caiu voltam para a fila.
  const travadas = await supabase
    .from("notificacoes")
    .update({ status: "pendente" })
    .eq("status", "enviando")
    .lt("updated_at", new Date(agora.getTime() - TRAVADA_APOS_MS).toISOString());
  if (travadas.error) throw travadas.error;

  // 2. O que passou do prazo nunca sai: é o que evita enviar tudo de uma vez ao ligar um provedor.
  const expiradas = await supabase
    .from("notificacoes")
    .update({ status: "expirada" })
    .eq("status", "pendente")
    .in("canal", CANAIS_DE_ENVIO)
    .lt("expira_em", agoraISO)
    .select("id");
  if (expiradas.error) throw expiradas.error;
  resumo.expiradas = (expiradas.data ?? []).length;

  // 3. Pendentes que já podem sair, só dos canais com provedor ligado: as linhas de um canal desligado ficam
  // sempre no começo da ordem e ocupariam as 50 vagas do lote, deixando o canal ligado parado até elas expirarem.
  // Canal fora do ar (WhatsApp desconectado): consulta UMA vez por ciclo e adia tudo daquele canal sem gastar tentativa.
  const prontos = new Map<string, boolean>();
  const canalPronto = async (nome: "whatsapp" | "email", canal: CanalEnvio): Promise<boolean> => {
    if (!canal.disponivel) return true;
    if (!prontos.has(nome)) {
      let ok = true;
      try {
        ok = await canal.disponivel();
      } catch {
        ok = true; // não conseguir perguntar não pode travar o envio: o envio em si decide
      }
      if (!ok) console.error(`[avisos] ${nome} indisponível (desconectado?): avisos adiados sem gastar tentativa`);
      prontos.set(nome, ok);
    }
    return prontos.get(nome) === true;
  };

  // O canal fora do ar também sai da consulta: senão as linhas dele (as mais antigas) ocupam o lote e o e-mail fica parado.
  const canaisLigados: string[] = [];
  if (deps.whatsapp && (await canalPronto("whatsapp", deps.whatsapp))) canaisLigados.push("whatsapp");
  if (deps.email && (await canalPronto("email", deps.email))) canaisLigados.push("email");
  if (canaisLigados.length === 0) return resumo;

  // Fora das 08–20h só os avisos urgentes entram na consulta (não ficam atrás de 50 avisos que esperam o dia).
  const janela = dentroDaJanela(agora);
  let consulta = supabase
    .from("notificacoes")
    .select("*")
    .eq("status", "pendente")
    .in("canal", canaisLigados)
    .lte("enviar_apos", agoraISO);
  if (!janela) consulta = consulta.in("tipo", TIPOS_URGENTES);
  // Chaves da administração (tela /avisos): tipo DESLIGADO não sai e nem ocupa vaga do lote. A linha fica na fila e expira sozinha
  // (nunca sai "atrasada" ao religar, depois do prazo). Erro ao ler as chaves propaga: sem saber, não se envia.
  const desligados = await tiposDesligados(supabase);
  if (desligados.length > 0) consulta = consulta.not("tipo", "in", `(${desligados.join(",")})`);
  const lista = await consulta.order("enviar_apos", { ascending: true }).limit(TAMANHO_DO_LOTE);
  if (lista.error) throw lista.error;
  let linhas = ((lista.data ?? []) as LinhaFila[]).filter((l) => !desligados.includes(l.tipo ?? ""));

  // Fora das 08–20h só saem os avisos da aula experimental que são do momento (confirmação e lembrete de 1h antes: uma aula
  // das 06h seria perdida se esperasse as 08h). O "como foi?" do dia seguinte respeita a janela.
  if (!janela) {
    const urgentes = linhas.filter((l) => TIPOS_URGENTES.includes(l.tipo ?? ""));
    resumo.adiadas = linhas.length - urgentes.length;
    if (urgentes.length === 0) return resumo;
    linhas = urgentes;
  }

  for (const linha of linhas) {
    const canal = linha.canal === "whatsapp" ? deps.whatsapp : deps.email;
    if (!canal) {
      resumo.adiadas++;
      continue;
    }
    if (!(await canalPronto(linha.canal, canal))) {
      resumo.adiadas++;
      continue;
    }

    const marcar = async (campos: Record<string, unknown>) => {
      await supabase.from("notificacoes").update(campos).eq("id", linha.id);
    };

    // Linha de WhatsApp de véspera que já estava na fila antes da regra (WhatsApp só no vencimento e no atraso): não sai.
    if (linha.canal === "whatsapp" && !whatsappPermitido(linha.tipo ?? "")) {
      await marcar({ status: "cancelada" });
      resumo.canceladas++;
      continue;
    }

    // Reenvio manual ou linha antiga pode chegar sem destino: nunca chamar o provedor com destino vazio.
    if (!linha.destino) {
      await marcar({ status: "sem_destino" });
      continue;
    }

    let texto = linha.texto;
    let variaveis = linha.variaveis;

    // Reavaliar a cobrança logo antes de enviar. Nunca "falha aberta": sem conseguir ler a cobrança, adia.
    if (linha.charge_id) {
      const { data: cobranca, error: erroCobranca } = await supabase
        .from("charges")
        .select("status, invoice_url, asaas_payment_id")
        .eq("id", linha.charge_id)
        .maybeSingle();
      if (erroCobranca) {
        console.error("[avisos] não consegui ler a cobrança; aviso adiado:", erroCobranca);
        resumo.adiadas++;
        continue;
      }
      // Cobrança apagada ou já encerrada (paga no meio do caminho, cancelada, estornada): sem aviso.
      if (!cobranca || COBRANCA_ENCERRADA.includes(cobranca.status)) {
        await marcar({ status: "cancelada" });
        resumo.canceladas++;
        continue;
      }
      // Pagou no Asaas e o portal ainda não baixou (webhook atrasado; a conciliação é de hora em hora): quem já pagou, mesmo
      // adiantado, não recebe lembrete. Falha ao consultar nunca bloqueia: vale o que o banco diz.
      if (deps.asaas && cobranca.asaas_payment_id && TIPOS_DE_COBRANCA.includes(linha.tipo ?? "")) {
        try {
          const p = await deps.asaas.buscarPagamento(cobranca.asaas_payment_id);
          if (p.status && PAGO_NO_ASAAS.includes(p.status)) {
            await marcar({ status: "cancelada" });
            resumo.canceladas++;
            continue;
          }
        } catch (erro) {
          console.error("[avisos] não consegui consultar o pagamento no Asaas; sigo com o status do portal:", erro);
        }
      }
      if (!cobranca.invoice_url) {
        await marcar({ status: "falhou", erro: "sem link" });
        resumo.falhas++;
        continue;
      }
      // O link pode ter surgido depois de o texto ser gerado (linha `falhou` por "sem link" e reenviada).
      if (!variaveis["link_regularizacao"]) {
        const { data: modelo } = await supabase
          .from("whatsapp_templates")
          .select("body")
          .eq("key", linha.template_key)
          .maybeSingle();
        if (!modelo?.body) {
          await marcar({
            status: "falhou",
            erro: "texto sem link e modelo indisponível para refazê-lo",
          });
          resumo.falhas++;
          continue;
        }
        variaveis = { ...variaveis, link_regularizacao: cobranca.invoice_url };
        texto = montarMensagem(modelo.body, variaveis);
      }
    }

    // Reserva condicional: se outro processo pegou a linha, não devolve nada e pulamos.
    const reserva = await supabase
      .from("notificacoes")
      .update({ status: "enviando", ...(texto !== linha.texto ? { texto, variaveis } : {}) })
      .eq("id", linha.id)
      .eq("status", "pendente")
      .select("id");
    if (reserva.error || (reserva.data ?? []).length === 0) continue;

    let resultado: ResultadoEnvio;
    try {
      resultado = await canal.enviar({
        canal: linha.canal,
        destino: linha.destino,
        assunto: linha.assunto ?? undefined,
        texto,
        templateKey: linha.template_key,
        variaveis,
        idempotencia: linha.id,
      });
    } catch (erro) {
      resultado = {
        ok: false,
        permanente: false,
        erro: erro instanceof Error ? erro.message : String(erro),
      };
    }

    const tentativas = linha.tentativas + 1;
    if (resultado.ok) {
      await supabase
        .from("notificacoes")
        .update({
          status: "enviada",
          id_externo: resultado.idExterno ?? null,
          enviado_em: agoraISO,
          tentativas,
          erro: null,
        })
        .eq("id", linha.id);
      resumo.enviadas++;
    } else if (resultado.permanente || tentativas > ATRASOS_RETENTATIVA_MIN.length) {
      await supabase
        .from("notificacoes")
        .update({ status: "falhou", erro: resultado.erro ?? "falha no envio", tentativas })
        .eq("id", linha.id);
      resumo.falhas++;
    } else {
      const espera = ATRASOS_RETENTATIVA_MIN[tentativas - 1] ?? 0;
      await supabase
        .from("notificacoes")
        .update({
          status: "pendente",
          tentativas,
          enviar_apos: new Date(agora.getTime() + espera * 60_000).toISOString(),
          erro: resultado.erro ?? null,
        })
        .eq("id", linha.id);
      resumo.adiadas++;
    }
  }

  return resumo;
}
