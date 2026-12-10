import type { SupabaseClient } from "@supabase/supabase-js";
import { brtParts } from "@/lib/brt";
import {
  endpointDePushValido,
  modalidadeAdultosDoDia,
  textoDoLembrete,
  textoDoPushDosAdultos,
  turmaDoPushDosAdultos,
  turmasParaLembrar,
  type TurmaDoLembrete,
} from "@/lib/lembrete-aula";

/**
 * Notificações no celular (Web Push). O cliente é o de serviço: tudo é escopado aqui pelo `userId` do login.
 * Quem manda de fato é `enviar` (injetado; em produção, `web-push.server.ts`), para os testes não saírem para a internet.
 */

export interface Inscricao {
  endpoint: string;
  p256dh: string;
  auth: string;
}

export interface Mensagem {
  titulo: string;
  corpo: string;
  url?: string;
  tag?: string;
}

/** Envia para um aparelho. Deve lançar um erro com `statusCode` 404/410 quando a inscrição não existe mais. */
export type EnviarPush = (inscricao: Inscricao, mensagem: Mensagem) => Promise<void>;

const MAX_APARELHOS_POR_PESSOA = 10;

const expirou = (e: unknown) => {
  const s = (e as { statusCode?: number } | null)?.statusCode;
  return s === 404 || s === 410;
};

/** Grava (ou reatribui ao login atual) o aparelho que aceitou notificações. */
export async function inscrever(deps: {
  supabase: SupabaseClient;
  userId: string;
  inscricao: { endpoint: string; keys: { p256dh: string; auth: string } };
  aparelho?: string | undefined;
}): Promise<{ ok: true }> {
  const { supabase, userId, inscricao } = deps;
  if (!endpointDePushValido(inscricao.endpoint)) throw new Error("Este navegador não é compatível com notificações.");
  const { error } = await supabase.from("push_inscricoes").upsert(
    {
      user_id: userId,
      endpoint: inscricao.endpoint,
      p256dh: inscricao.keys.p256dh,
      auth: inscricao.keys.auth,
      aparelho: (deps.aparelho ?? "").slice(0, 120) || null,
      falhas: 0,
    },
    { onConflict: "endpoint" },
  );
  if (error) throw error;

  // Limita aparelhos por pessoa (apaga os mais antigos): reinstalar o app várias vezes não acumula lixo.
  const { data } = await supabase.from("push_inscricoes").select("id").eq("user_id", userId).order("created_at", { ascending: false });
  const sobra = ((data ?? []) as Array<{ id: string }>).slice(MAX_APARELHOS_POR_PESSOA).map((r) => r.id);
  if (sobra.length > 0) await supabase.from("push_inscricoes").delete().in("id", sobra);
  return { ok: true };
}

/** Remove o aparelho, só se for do próprio login. */
export async function cancelarInscricao(deps: { supabase: SupabaseClient; userId: string; endpoint: string }): Promise<{ ok: true }> {
  const { error } = await deps.supabase.from("push_inscricoes").delete().eq("endpoint", deps.endpoint).eq("user_id", deps.userId);
  if (error) throw error;
  return { ok: true };
}

async function enviarParaInscricoes(
  supabase: SupabaseClient,
  enviar: EnviarPush,
  inscricoes: Array<Inscricao & { id: string; falhas?: number }>,
  mensagem: Mensagem,
): Promise<{ enviadas: number; falhas: number }> {
  let enviadas = 0;
  let falhas = 0;
  for (const i of inscricoes) {
    try {
      await enviar({ endpoint: i.endpoint, p256dh: i.p256dh, auth: i.auth }, mensagem);
      enviadas++;
      await supabase.from("push_inscricoes").update({ ultimo_envio_em: new Date().toISOString(), falhas: 0 }).eq("id", i.id);
    } catch (e) {
      falhas++;
      if (expirou(e) || (i.falhas ?? 0) >= 9) await supabase.from("push_inscricoes").delete().eq("id", i.id);
      else await supabase.from("push_inscricoes").update({ falhas: (i.falhas ?? 0) + 1 }).eq("id", i.id);
    }
  }
  return { enviadas, falhas };
}

/** "Enviar teste": só para os aparelhos do próprio login. */
export async function enviarTeste(deps: { supabase: SupabaseClient; userId: string; enviar: EnviarPush }): Promise<{ enviadas: number }> {
  const { data, error } = await deps.supabase.from("push_inscricoes").select("id, endpoint, p256dh, auth, falhas").eq("user_id", deps.userId);
  if (error) throw error;
  const lista = (data ?? []) as Array<Inscricao & { id: string; falhas: number }>;
  if (lista.length === 0) throw new Error("Nenhum aparelho com notificações ativas neste login.");
  const r = await enviarParaInscricoes(deps.supabase, deps.enviar, lista, {
    titulo: "Notificações ativas ✅",
    corpo: "Você vai receber o lembrete das suas aulas 1 hora antes.",
    url: "/painel",
    tag: "teste",
  });
  if (r.enviadas === 0) throw new Error("Não consegui entregar no aparelho. Desative e ative de novo.");
  return { enviadas: r.enviadas };
}

type LinhaMatricula = {
  class_id: string;
  students: {
    id: string;
    full_name: string;
    status: string;
    is_minor: boolean | null;
    user_id: string | null;
    guardian_students: Array<{ guardians: { user_id: string | null } | null }> | null;
  } | null;
};

export interface ResumoLembretes {
  turmas: number;
  pessoas: number;
  enviadas: number;
  falhas: number;
}

/**
 * Fase do timer (a cada 15 min): para cada turma ativa que começa na próxima hora, avisa quem tem aparelho inscrito —
 * o aluno ativo matriculado na turma e, se ele for menor, os responsáveis. Uma notificação por pessoa e turma no dia
 * (reserva em `push_lembretes_aula` antes de enviar). Responsável com dois filhos na mesma turma recebe uma só.
 */
export async function enviarLembretesDeAula(deps: { supabase: SupabaseClient; enviar: EnviarPush; agora?: Date }): Promise<ResumoLembretes> {
  const { supabase, enviar } = deps;
  const agora = brtParts(deps.agora ?? new Date());
  const resumo: ResumoLembretes = { turmas: 0, pessoas: 0, enviadas: 0, falhas: 0 };

  const { data: turmasDb, error } = await supabase.from("classes").select("id, name, weekdays, start_time, age_group").eq("active", true);
  if (error) throw error;
  const todas = (turmasDb ?? []) as TurmaDoLembrete[];
  const turmas = turmasParaLembrar(todas, agora.weekday, agora.minutes);
  resumo.turmas = turmas.length;

  // Push oficial dos adultos (19h): erro aqui não impede os lembretes das turmas abaixo.
  try {
    const r = await enviarPushDosAdultos({ supabase, enviar, turmas: todas, agora });
    resumo.pessoas += r.pessoas;
    resumo.enviadas += r.enviadas;
    resumo.falhas += r.falhas;
    if (r.pessoas > 0) resumo.turmas++;
  } catch (e) {
    console.error("[push] push das 19h dos adultos falhou:", e instanceof Error ? e.message : e);
  }
  if (turmas.length === 0) return resumo;

  for (const turma of turmas) {
    const { data: mats, error: erroMat } = await supabase
      .from("class_enrollments")
      .select("class_id, students(id, full_name, status, is_minor, user_id, guardian_students(guardians(user_id)))")
      .eq("class_id", turma.id)
      .eq("active", true);
    if (erroMat) throw erroMat;

    // Turma sem alunos vinculados é "aberta" (a presença aceita qualquer aluno ativo da faixa) e quase nenhum aluno tem vínculo:
    // o lembrete vai para os alunos ativos da faixa etária da turma (Kids: menores, via responsável; Adulto: maiores).
    // Só entra quem tem aparelho inscrito (a busca de aparelhos abaixo).
    let lista = (mats ?? []) as unknown as LinhaMatricula[];
    if (lista.length === 0 && (turma.age_group === "kids" || turma.age_group === "adult")) {
      let q = supabase
        .from("students")
        .select("id, full_name, status, is_minor, user_id, guardian_students(guardians(user_id))")
        .eq("status", "ativo");
      q = turma.age_group === "kids" ? q.eq("is_minor", true) : q.or("is_minor.is.null,is_minor.eq.false");
      const { data: faixa, error: erroFaixa } = await q;
      if (erroFaixa) throw erroFaixa;
      lista = ((faixa ?? []) as unknown as LinhaMatricula["students"][]).map((students) => ({ class_id: turma.id, students }));
    }

    // user_id -> { é aluno da turma?, nomes dos dependentes }
    const destinos = new Map<string, { proprio: boolean; dependentes: string[] }>();
    for (const m of lista) {
      const a = m.students;
      if (!a || a.status !== "ativo") continue;
      if (a.user_id) {
        const d = destinos.get(a.user_id) ?? { proprio: false, dependentes: [] };
        d.proprio = true;
        destinos.set(a.user_id, d);
      }
      if (a.is_minor) {
        for (const gs of a.guardian_students ?? []) {
          const uid = gs.guardians?.user_id;
          if (!uid || uid === a.user_id) continue;
          const d = destinos.get(uid) ?? { proprio: false, dependentes: [] };
          d.dependentes.push(a.full_name);
          destinos.set(uid, d);
        }
      }
    }
    if (destinos.size === 0) continue;

    const { data: insc, error: erroInsc } = await supabase
      .from("push_inscricoes")
      .select("id, user_id, endpoint, p256dh, auth, falhas")
      .in("user_id", [...destinos.keys()]);
    if (erroInsc) throw erroInsc;
    const porPessoa = new Map<string, Array<Inscricao & { id: string; falhas: number }>>();
    for (const i of (insc ?? []) as Array<Inscricao & { id: string; user_id: string; falhas: number }>)
      porPessoa.set(i.user_id, [...(porPessoa.get(i.user_id) ?? []), i]);

    for (const [userId, aparelhos] of porPessoa) {
      const destino = destinos.get(userId);
      if (!destino) continue;
      // Reserva antes de enviar: dois ciclos (ou dois servidores) nunca mandam o mesmo lembrete.
      const { data: reserva, error: erroReserva } = await supabase
        .from("push_lembretes_aula")
        .upsert({ user_id: userId, class_id: turma.id, data: agora.todayISO }, { onConflict: "user_id,class_id,data", ignoreDuplicates: true })
        .select("user_id");
      if (erroReserva) throw erroReserva;
      if (!reserva || (reserva as unknown[]).length === 0) continue;

      resumo.pessoas++;
      const { titulo, corpo } = textoDoLembrete({ turma: turma.name, inicio: turma.start_time, ...destino });
      const r = await enviarParaInscricoes(supabase, enviar, aparelhos, { titulo, corpo, url: "/painel", tag: `aula-${turma.id}` });
      resumo.enviadas += r.enviadas;
      resumo.falhas += r.falhas;
    }
  }
  return resumo;
}

/**
 * Push oficial das 19h para os ADULTOS (segunda, quarta e sexta: Jiu-Jitsu com kimono; terça e quinta: sem kimono). Vai para todo aluno
 * adulto ativo com login e aparelho inscrito, tenha ou não vínculo com a turma (quase nenhum adulto tem). Uma por pessoa e dia
 * (`push_lembretes_aula`, usando a turma da noite como chave).
 */
export async function enviarPushDosAdultos(deps: {
  supabase: SupabaseClient;
  enviar: EnviarPush;
  turmas: TurmaDoLembrete[];
  agora: { weekday: number; minutes: number; todayISO: string };
}): Promise<{ pessoas: number; enviadas: number; falhas: number }> {
  const { supabase, enviar, turmas, agora } = deps;
  const resultado = { pessoas: 0, enviadas: 0, falhas: 0 };
  const turma = turmaDoPushDosAdultos(turmas, agora.weekday, agora.minutes);
  const modalidade = modalidadeAdultosDoDia(agora.weekday);
  if (!turma || !modalidade) return resultado;

  const { data: alunos, error } = await supabase
    .from("students")
    .select("user_id")
    .eq("status", "ativo")
    .not("user_id", "is", null)
    .or("is_minor.is.null,is_minor.eq.false");
  if (error) throw error;
  const usuarios = [...new Set(((alunos ?? []) as Array<{ user_id: string | null }>).map((a) => a.user_id).filter((u): u is string => !!u))];
  if (usuarios.length === 0) return resultado;

  const porPessoa = new Map<string, Array<Inscricao & { id: string; falhas: number }>>();
  for (let i = 0; i < usuarios.length; i += 200) {
    const { data: insc, error: erroInsc } = await supabase
      .from("push_inscricoes")
      .select("id, user_id, endpoint, p256dh, auth, falhas")
      .in("user_id", usuarios.slice(i, i + 200));
    if (erroInsc) throw erroInsc;
    for (const x of (insc ?? []) as Array<Inscricao & { id: string; user_id: string; falhas: number }>)
      porPessoa.set(x.user_id, [...(porPessoa.get(x.user_id) ?? []), x]);
  }

  const { titulo, corpo } = textoDoPushDosAdultos({ modalidade, inicio: turma.start_time });
  for (const [userId, aparelhos] of porPessoa) {
    const { data: reserva, error: erroReserva } = await supabase
      .from("push_lembretes_aula")
      .upsert({ user_id: userId, class_id: turma.id, data: agora.todayISO }, { onConflict: "user_id,class_id,data", ignoreDuplicates: true })
      .select("user_id");
    if (erroReserva) throw erroReserva;
    if (!reserva || (reserva as unknown[]).length === 0) continue;
    resultado.pessoas++;
    const r = await enviarParaInscricoes(supabase, enviar, aparelhos, { titulo, corpo, url: "/painel", tag: `adultos-${agora.todayISO}` });
    resultado.enviadas += r.enviadas;
    resultado.falhas += r.falhas;
  }
  return resultado;
}
