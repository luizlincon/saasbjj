// Aula experimental: grade, agendamento e avisos de WhatsApp (confirmação, lembrete 1 h antes, "como foi?" no dia seguinte).
// Só servidor. O visitante nunca fala direto com o banco: tudo passa por aqui, com limites e conferências.
import type { SupabaseClient } from "@supabase/supabase-js";
import { montarMensagem } from "@/lib/avisos/mensagem";
import { brtParts } from "@/lib/brt";
import {
  agendarAvisos,
  chaveOcupacao,
  DIAS_A_FRENTE,
  diaTexto,
  gerarGrade,
  instanteDoInicio,
  type AulaDisponivel,
  type TipoPublico,
  type TurmaGrade,
} from "@/lib/experimental";
import { emailValido, normalizarTelefone } from "@/lib/whatsapp";

type Linha = Record<string, any>;

export class ExperimentalError extends Error {}

/** Endereço quando a academia ainda não cadastrou o dela em Configurações. */
export const ENDERECO_PADRAO = "St. Tradicional, Quadra 75 · Planaltina, Brasília - DF";
/** Quantas aulas experimentais futuras o mesmo WhatsApp pode ter marcadas ao mesmo tempo. */
export const MAXIMO_FUTURAS_POR_TELEFONE = 2;

const primeiroNome = (nome: string) => nome.trim().split(/\s+/)[0] ?? "";

function datasFechadas(settings: Linha | null): Set<string> {
  const fechadas = new Set<string>();
  for (const bruto of [settings?.["closed_days"], settings?.["holidays"]]) {
    if (!Array.isArray(bruto)) continue;
    for (const item of bruto) {
      const d = typeof item === "string" ? item : typeof item?.date === "string" ? item.date : typeof item?.data === "string" ? item.data : null;
      if (d && /^\d{4}-\d{2}-\d{2}/.test(d)) fechadas.add(d.slice(0, 10));
    }
  }
  return fechadas;
}

export async function carregarGrade(admin: SupabaseClient, tipo: TipoPublico, agora: Date = new Date()): Promise<AulaDisponivel[]> {
  const hoje = brtParts(agora).todayISO;
  const { data: turmas, error } = await admin.from("classes").select("id, name, weekdays, start_time, end_time, age_group").eq("active", true);
  if (error) throw error;
  const fim = new Date(agora.getTime() + (DIAS_A_FRENTE + 2) * 86_400_000).toISOString().slice(0, 10);
  const { data: marcadas, error: e2 } = await admin.from("aulas_experimentais").select("class_id, data").in("status", ["agendada", "compareceu"]).gte("data", hoje).lte("data", fim);
  if (e2) throw e2;
  const ocupacao: Record<string, number> = {};
  for (const m of (marcadas ?? []) as Linha[]) {
    const k = chaveOcupacao(m["class_id"], m["data"]);
    ocupacao[k] = (ocupacao[k] ?? 0) + 1;
  }
  const { data: settings } = await admin.from("academy_settings").select("closed_days, holidays").maybeSingle();
  return gerarGrade({ turmas: (turmas ?? []) as TurmaGrade[], tipo, hoje, agora, ocupacao, fechados: datasFechadas(settings as Linha | null) });
}

export interface DadosAgendamento {
  classId: string;
  data: string;
  tipo: TipoPublico;
  /** Quem vai treinar (a criança, no Kids). */
  alunoNome: string;
  idade?: number | null | undefined;
  /** Quem recebe as mensagens (o próprio aluno, ou o responsável no Kids). */
  contatoNome: string;
  telefone: string;
  email?: string | null | undefined;
}

export interface ResultadoAgendamento {
  id: string;
  turma: string;
  quando: string;
  hora: string;
  avisos: boolean;
}

function validarDados(d: DadosAgendamento): { telefone: string; email: string | null } {
  if (d.alunoNome.trim().length < 3) throw new ExperimentalError("Informe o nome completo de quem vai treinar.");
  if (d.contatoNome.trim().length < 3) throw new ExperimentalError("Informe o nome completo para contato.");
  const telefone = normalizarTelefone(d.telefone);
  if (!telefone) throw new ExperimentalError("Informe um WhatsApp válido, com DDD.");
  if (d.tipo === "kids" && !(typeof d.idade === "number" && d.idade >= 3 && d.idade <= 15)) throw new ExperimentalError("Informe a idade da criança (de 3 a 15 anos).");
  const email = d.email?.trim() ? emailValido(d.email) : null;
  if (d.email?.trim() && !email) throw new ExperimentalError("O e-mail informado não parece válido.");
  return { telefone, email };
}

/** Marca a aula, cria o lead e enfileira os avisos. Lança `ExperimentalError` com mensagem para o visitante. */
export async function agendarAula(admin: SupabaseClient, d: DadosAgendamento, opcoes: { agora?: Date; siteUrl?: string | undefined } = {}): Promise<ResultadoAgendamento> {
  const agora = opcoes.agora ?? new Date();
  const { telefone, email } = validarDados(d);

  const grade = await carregarGrade(admin, d.tipo, agora);
  const aula = grade.find((a) => a.classId === d.classId && a.data === d.data);
  if (!aula) throw new ExperimentalError("Esse horário não está mais disponível. Escolha outro.");
  if (aula.vagas <= 0) throw new ExperimentalError("Esse horário está lotado. Escolha outro.");

  const hoje = brtParts(agora).todayISO;
  const { data: futuras, error: eFut } = await admin.from("aulas_experimentais").select("id").eq("telefone", telefone).eq("status", "agendada").gte("data", hoje);
  if (eFut) throw eFut;
  if ((futuras ?? []).length >= MAXIMO_FUTURAS_POR_TELEFONE) throw new ExperimentalError("Você já tem aulas experimentais marcadas. Compareça a elas ou fale com a recepção para marcar mais.");

  const { data: criada, error } = await admin
    .from("aulas_experimentais")
    .insert({
      class_id: d.classId,
      data: d.data,
      para_kids: d.tipo === "kids",
      aluno_nome: d.alunoNome.trim(),
      idade: d.idade ?? null,
      contato_nome: d.contatoNome.trim(),
      telefone,
      email,
    })
    .select("id")
    .single();
  if (error) {
    if ((error as { code?: string }).code === "23505") throw new ExperimentalError("Você já marcou essa aula.");
    throw error;
  }
  const id = (criada as Linha)["id"] as string;

  // Lead: quem agenda a experimental fica nas Oportunidades até se matricular. Falha aqui não desfaz o agendamento.
  const { error: eLead } = await admin.from("leads").insert({
    origem: "aula_experimental",
    nome: d.contatoNome.trim(),
    telefone,
    email,
    detalhe: `Aula experimental ${d.tipo === "kids" ? "Kids" : "Adulto"}: ${aula.turma}, ${diaTexto(aula.data)} às ${aula.inicio}${d.alunoNome.trim() !== d.contatoNome.trim() ? ` · aluno: ${d.alunoNome.trim()}` : ""}`,
    experimental_id: id,
  });
  if (eLead && (eLead as { code?: string }).code !== "23505") console.error("[experimental] lead não criado:", eLead);

  let avisos = true;
  try {
    await enfileirarAvisos(admin, { id, aula, d, telefone, agora, siteUrl: opcoes.siteUrl });
  } catch (e) {
    avisos = false;
    console.error("[experimental] avisos não enfileirados:", e);
  }
  return { id, turma: aula.turma, quando: diaTexto(aula.data), hora: aula.inicio, avisos };
}

interface Destino {
  teacherId: string | null;
  telefone: string;
}

/** Quem avisar no WhatsApp pela academia: o professor da turma; sem ele, os professores ativos com telefone; sem eles, o WhatsApp da academia. */
export async function destinosDoProfessor(admin: SupabaseClient, classId: string): Promise<{ whatsapp: Destino[]; painelProfessor: string | null }> {
  const { data: turma } = await admin.from("classes").select("teacher_id, teachers(id, phone, user_id)").eq("id", classId).maybeSingle();
  const prof = ((turma as Linha | null)?.["teachers"] ?? null) as Linha | null;
  const whatsapp: Destino[] = [];
  const vistos = new Set<string>();
  const adicionar = (teacherId: string | null, bruto: string | null | undefined) => {
    const tel = normalizarTelefone(bruto);
    if (tel && !vistos.has(tel)) {
      vistos.add(tel);
      whatsapp.push({ teacherId, telefone: tel });
    }
  };
  if (prof) adicionar(prof["id"], prof["phone"]);
  if (whatsapp.length === 0) {
    const { data: todos } = await admin.from("teachers").select("id, phone").eq("active", true);
    for (const t of (todos ?? []) as Linha[]) adicionar(t["id"], t["phone"]);
  }
  if (whatsapp.length === 0) {
    const { data: s } = await admin.from("academy_settings").select("whatsapp, phone").maybeSingle();
    adicionar(null, (s as Linha | null)?.["whatsapp"] ?? (s as Linha | null)?.["phone"]);
  }
  return { whatsapp, painelProfessor: prof?.["user_id"] ? (prof["id"] as string) : null };
}

async function enfileirarAvisos(admin: SupabaseClient, c: { id: string; aula: AulaDisponivel; d: DadosAgendamento; telefone: string; agora: Date; siteUrl?: string | undefined }) {
  const chaves = ["experimental_agendada", "experimental_professor", "experimental_lembrete", "experimental_lembrete_professor", "experimental_pos"];
  const { data: modelos, error } = await admin.from("whatsapp_templates").select("key, body").in("key", chaves).eq("active", true);
  if (error) throw error;
  const corpo = new Map(((modelos ?? []) as Linha[]).map((m) => [m["key"] as string, m["body"] as string]));

  const { data: settings } = await admin.from("academy_settings").select("address").maybeSingle();
  const inicio = instanteDoInicio(c.aula.data, c.aula.inicio);
  const agenda = agendarAvisos(inicio, c.agora);
  const site = (c.siteUrl ?? "").replace(/\/$/, "");
  const variaveis: Record<string, string> = {
    nome: primeiroNome(c.d.contatoNome),
    aluno: c.d.alunoNome.trim(),
    turma: c.aula.turma,
    data: diaTexto(c.aula.data),
    hora: c.aula.inicio,
    endereco: ((settings as Linha | null)?.["address"] as string | null)?.trim() || ENDERECO_PADRAO,
    tipo: c.d.tipo === "kids" ? "Kids" : "Adulto",
    contato: c.d.contatoNome.trim(),
    telefone: c.telefone,
    link_matricula: site ? `${site}/matricula` : "o site da academia",
  };
  const linhas: Array<Record<string, unknown>> = [];
  const agoraISO = c.agora.toISOString();
  const dia = 86_400_000;

  const base = (tipo: string, extra: Record<string, unknown>) => {
    const modelo = corpo.get(tipo);
    if (!modelo) {
      console.error(`[experimental] modelo "${tipo}" ausente ou inativo em whatsapp_templates: aviso não gerado`);
      return;
    }
    linhas.push({ tipo, template_key: tipo, variaveis, texto: montarMensagem(modelo, variaveis), assunto: null, experimental_id: c.id, status: "pendente", ...extra });
  };

  // Para quem vai treinar (ou o responsável, no Kids)
  base("experimental_agendada", { chave: `exp:${c.id}:agendada:whatsapp`, canal: "whatsapp", destinatario_tipo: "lead", destino: c.telefone, enviar_apos: agoraISO, expira_em: new Date(Math.max(inicio.getTime(), c.agora.getTime() + dia)).toISOString() });
  if (agenda.lembreteEm) base("experimental_lembrete", { chave: `exp:${c.id}:lembrete:whatsapp`, canal: "whatsapp", destinatario_tipo: "lead", destino: c.telefone, enviar_apos: agenda.lembreteEm.toISOString(), expira_em: inicio.toISOString() });
  base("experimental_pos", { chave: `exp:${c.id}:pos:whatsapp`, canal: "whatsapp", destinatario_tipo: "lead", destino: c.telefone, enviar_apos: agenda.posEm.toISOString(), expira_em: new Date(agenda.posEm.getTime() + dia).toISOString() });

  // Para o professor: WhatsApp (agendamento e lembrete de 1 h) + cartão no painel
  const prof = await destinosDoProfessor(admin, c.aula.classId);
  for (const dest of prof.whatsapp) {
    const quem = dest.teacherId ?? `n${dest.telefone}`;
    base("experimental_professor", { chave: `exp:${c.id}:prof:whatsapp:${quem}`, canal: "whatsapp", destinatario_tipo: "professor", teacher_id: dest.teacherId, destino: dest.telefone, enviar_apos: agoraISO, expira_em: new Date(Math.max(inicio.getTime(), c.agora.getTime() + dia)).toISOString() });
    if (agenda.lembreteEm) base("experimental_lembrete_professor", { chave: `exp:${c.id}:profl:whatsapp:${quem}`, canal: "whatsapp", destinatario_tipo: "professor", teacher_id: dest.teacherId, destino: dest.telefone, enviar_apos: agenda.lembreteEm.toISOString(), expira_em: inicio.toISOString() });
  }
  base("experimental_professor", {
    chave: `exp:${c.id}:prof:painel:${prof.painelProfessor ?? "admin"}`,
    canal: "painel",
    destinatario_tipo: prof.painelProfessor ? "professor" : "admin",
    teacher_id: prof.painelProfessor,
    destino: null,
    enviar_apos: agoraISO,
    expira_em: new Date(Math.max(inicio.getTime(), c.agora.getTime() + dia)).toISOString(),
  });

  if (linhas.length === 0) return;
  const { error: eIns } = await admin.from("notificacoes").upsert(linhas, { onConflict: "chave", ignoreDuplicates: true });
  if (eIns) throw eIns;
}

export type StatusExperimental = "compareceu" | "faltou" | "cancelada" | "matriculou";

/** Avisos pendentes que não fazem mais sentido para cada novo estado da aula. */
const CANCELAR: Record<StatusExperimental, string[]> = {
  compareceu: ["experimental_lembrete", "experimental_lembrete_professor"],
  faltou: ["experimental_lembrete", "experimental_lembrete_professor", "experimental_pos"],
  cancelada: ["experimental_agendada", "experimental_professor", "experimental_lembrete", "experimental_lembrete_professor", "experimental_pos"],
  matriculou: ["experimental_lembrete", "experimental_lembrete_professor", "experimental_pos"],
};

export async function atualizarStatusExperimental(admin: SupabaseClient, id: string, status: StatusExperimental): Promise<void> {
  const { data: aula, error } = await admin.from("aulas_experimentais").update({ status }).eq("id", id).select("id").maybeSingle();
  if (error) throw error;
  if (!aula) throw new ExperimentalError("Aula não encontrada.");
  const { error: eN } = await admin.from("notificacoes").update({ status: "cancelada" }).eq("experimental_id", id).eq("status", "pendente").in("tipo", CANCELAR[status]);
  if (eN) throw eN;
  if (status === "matriculou") {
    const { error: eL } = await admin.from("leads").update({ status: "convertido" }).eq("experimental_id", id);
    if (eL) throw eL;
  }
}

/**
 * Chamado quando uma matrícula é paga: quem fez aula experimental com este WhatsApp virou aluno, então o "venha se matricular"
 * não deve mais sair. Nunca derruba a ativação (quem chama captura o erro).
 */
export async function marcarMatriculouPorTelefones(admin: SupabaseClient, telefones: Array<string | null | undefined>): Promise<number> {
  const normalizados = [...new Set(telefones.map((t) => normalizarTelefone(t)).filter((t): t is string => !!t))];
  if (normalizados.length === 0) return 0;
  const { data, error } = await admin.from("aulas_experimentais").select("id").in("telefone", normalizados).in("status", ["agendada", "compareceu", "faltou"]);
  if (error) throw error;
  const aulas = (data ?? []) as Linha[];
  for (const a of aulas) await atualizarStatusExperimental(admin, a["id"], "matriculou");
  return aulas.length;
}
