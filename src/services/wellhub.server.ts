import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { montarMensagem } from "@/lib/avisos/mensagem";
import { idDoEvento, interpretarEvento, quandoTexto, type EventoWellhub } from "@/lib/wellhub";
import { destinosDoProfessor } from "./experimental.server";

/**
 * Recebimento dos avisos (webhooks) do Wellhub. Só servidor.
 *
 * Fluxo: confere a assinatura (HMAC-SHA1 do corpo bruto com o segredo combinado) -> guarda o evento de forma idempotente ->
 * liga à turma do sistema pelo código da aula no Wellhub -> avisa os professores (WhatsApp e cartão no painel, pela fila de avisos).
 * O Wellhub dá 1 s de prazo e repete se demorar: por isso só grava e enfileira, nada de chamada externa.
 *
 * ATENÇÃO: este serviço RECEBE e AVISA. Confirmar o agendamento no Wellhub (o parceiro tem 15 minutos, senão o pedido é
 * recusado sozinho) depende da Booking API e das credenciais do Wellhub e ainda não está ligado.
 */

type Linha = Record<string, any>;

/** `true` se `assinatura` é o HMAC-SHA1 (hex) do corpo bruto com `segredo`. Comparação em tempo constante. */
export function assinaturaConfere(corpoBruto: string, assinatura: string | null | undefined, segredo: string | undefined): boolean {
  if (!segredo || !assinatura) return false;
  const esperado = createHmac("sha1", segredo).update(corpoBruto).digest("hex");
  const recebido = assinatura.trim().toLowerCase().replace(/^sha1=/, "");
  const a = Buffer.from(recebido);
  const b = Buffer.from(esperado);
  return a.length === b.length && timingSafeEqual(a, b);
}

export type ResultadoRecebimento =
  | { ok: true; duplicado: boolean; tipo: string; avisados: number }
  | { ok: false; status: 400 | 401 | 503; erro: string };

export interface DepsWellhub {
  supabase: SupabaseClient;
  segredo: string | undefined;
  agora?: () => Date;
}

const UM_DIA = 86_400_000;

export async function receberEventoWellhub(corpoBruto: string, assinatura: string | null, deps: DepsWellhub): Promise<ResultadoRecebimento> {
  if (!deps.segredo) return { ok: false, status: 503, erro: "webhook_nao_configurado" };
  if (!assinaturaConfere(corpoBruto, assinatura, deps.segredo)) return { ok: false, status: 401, erro: "assinatura_invalida" };

  let corpo: unknown;
  try {
    corpo = JSON.parse(corpoBruto);
  } catch {
    return { ok: false, status: 400, erro: "corpo_invalido" };
  }
  const evento = interpretarEvento(corpo);
  if (!evento) return { ok: false, status: 400, erro: "evento_desconhecido" };

  const { supabase } = deps;
  const agora = (deps.agora ?? (() => new Date()))();
  const eventoId = idDoEvento(evento, createHash("sha256").update(corpoBruto).digest("hex").slice(0, 32));

  // Turma do sistema ligada à aula do Wellhub (se já foi cadastrada na aba Wellhub)
  let classId: string | null = null;
  let turmaNome: string | null = null;
  if (evento.wellhubClassId) {
    const { data: liga } = await supabase
      .from("wellhub_turmas")
      .select("class_id, classes(name)")
      .eq("wellhub_class_id", evento.wellhubClassId)
      .maybeSingle();
    classId = ((liga as Linha | null)?.["class_id"] as string | undefined) ?? null;
    turmaNome = (((liga as Linha | null)?.["classes"] as Linha | null)?.["name"] as string | undefined) ?? null;
  }

  const status = evento.tipo === "cancelamento" ? "cancelado" : evento.tipo === "checkin" ? "compareceu" : evento.tipo === "agendamento" ? "recebido" : "outro";
  const { data: criado, error } = await supabase
    .from("wellhub_agendamentos")
    .insert({
      evento_id: eventoId,
      tipo: evento.tipoOriginal.slice(0, 60),
      booking_number: evento.bookingNumber,
      wellhub_user: evento.usuario,
      usuario_nome: evento.usuarioNome,
      wellhub_class_id: evento.wellhubClassId,
      wellhub_slot_id: evento.wellhubSlotId,
      class_id: classId,
      inicio: evento.inicio,
      status,
      payload: corpo,
    })
    .select("id")
    .maybeSingle();
  if (error) {
    // 23505 = o Wellhub reenviou o mesmo evento: já foi tratado.
    if ((error as { code?: string }).code === "23505") return { ok: true, duplicado: true, tipo: evento.tipoOriginal, avisados: 0 };
    throw error;
  }

  let avisados = 0;
  if (evento.tipo === "agendamento" && criado?.id) {
    avisados = await avisarProfessores(supabase, { registroId: String(criado.id), eventoId, evento, classId, turmaNome, agora });
  } else if (evento.tipo === "cancelamento" && evento.bookingNumber) {
    // O agendamento foi cancelado: o aviso que ainda não saiu perdeu o sentido; o registro original passa a "cancelado".
    await supabase.from("notificacoes").update({ status: "cancelada" }).like("chave", `wh:${evento.bookingNumber}:%`).eq("status", "pendente");
    await supabase.from("wellhub_agendamentos").update({ status: "cancelado" }).eq("booking_number", evento.bookingNumber).eq("tipo", "booking-requested");
  } else if (evento.tipo === "checkin" && evento.bookingNumber) {
    await supabase.from("wellhub_agendamentos").update({ status: "compareceu" }).eq("booking_number", evento.bookingNumber).eq("tipo", "booking-requested");
  }
  return { ok: true, duplicado: false, tipo: evento.tipoOriginal, avisados };
}

async function avisarProfessores(
  supabase: SupabaseClient,
  c: { registroId: string; eventoId: string; evento: EventoWellhub; classId: string | null; turmaNome: string | null; agora: Date },
): Promise<number> {
  const { data: modelo, error } = await supabase.from("whatsapp_templates").select("body").eq("key", "wellhub_professor").eq("active", true).maybeSingle();
  if (error) throw error;
  if (!modelo) {
    console.error('[wellhub] modelo "wellhub_professor" ausente ou inativo em whatsapp_templates: aviso não gerado');
    return 0;
  }

  const quando = quandoTexto(c.evento.inicio);
  const variaveis: Record<string, string> = {
    aluno: c.evento.usuarioNome ?? "Cliente Wellhub",
    turma: c.turmaNome ?? `turma a confirmar (aula ${c.evento.wellhubClassId ?? "sem código"} no Wellhub)`,
    data: quando.data,
    hora: quando.hora,
  };
  const texto = montarMensagem((modelo as Linha)["body"] as string, variaveis);
  const inicio = c.evento.inicio ? new Date(c.evento.inicio) : null;
  const expiraEm = new Date(Math.max(inicio?.getTime() ?? 0, c.agora.getTime() + UM_DIA)).toISOString();
  const prefixo = `wh:${c.evento.bookingNumber ?? c.registroId}`;
  const agoraISO = c.agora.toISOString();

  const linhas: Array<Record<string, unknown>> = [];
  const base = (extra: Record<string, unknown>) =>
    linhas.push({ tipo: "wellhub_professor", template_key: "wellhub_professor", variaveis, texto, assunto: null, status: "pendente", enviar_apos: agoraISO, expira_em: expiraEm, ...extra });

  // Sem turma ligada, avisa os professores ativos e a administração (a aba Wellhub mostra o que falta ligar)
  const prof = c.classId ? await destinosDoProfessor(supabase, c.classId) : await destinosDoProfessor(supabase, "00000000-0000-0000-0000-000000000000");
  for (const dest of prof.whatsapp) {
    const quem = dest.teacherId ?? `n${dest.telefone}`;
    base({ chave: `${prefixo}:whatsapp:${quem}`, canal: "whatsapp", destinatario_tipo: "professor", teacher_id: dest.teacherId, destino: dest.telefone });
  }
  base({
    chave: `${prefixo}:painel:${prof.painelProfessor ?? "admin"}`,
    canal: "painel",
    destinatario_tipo: prof.painelProfessor ? "professor" : "admin",
    teacher_id: prof.painelProfessor,
    destino: null,
  });

  const { error: eIns } = await supabase.from("notificacoes").upsert(linhas, { onConflict: "chave", ignoreDuplicates: true });
  if (eIns) throw eIns;
  await supabase.from("wellhub_agendamentos").update({ avisado_em: agoraISO }).eq("id", c.registroId);
  return linhas.length;
}
