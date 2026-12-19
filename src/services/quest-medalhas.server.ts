import type { SupabaseClient } from "@supabase/supabase-js";
import { tabelaAusente } from "@/lib/checkmat-quest";
import {
  imagemSegura,
  maiorSequenciaDeSemanas,
  medalhasParaConceder,
  medalhaValeParaPerfil,
  melhorMesDePresencas,
  progressoDaMedalha,
  textoDoCriterio,
  type EstatisticasDoAluno,
  type MedalhaDef,
  type Raridade,
} from "@/lib/quest-medalhas";

/**
 * Medalhas do FlowFight Quest (Fase 5). O cliente é o de serviço: o escopo ao aluno é feito pelo chamador (`alunosDoUsuario`).
 * Medalha é reconhecimento: nada aqui toca em presença, graduação, cobrança nem matrícula. Conceder é IDEMPOTENTE
 * (UNIQUE aluno+medalha, e o GÁS de recompensa tem chave única), então abrir a tela duas vezes ou repetir a chamada nunca duplica.
 */

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Linha = Record<string, any>;

export interface MedalhaDoAluno {
  id: string;
  nome: string;
  descricao: string;
  icone: string;
  /** Arte própria (https ou caminho do site), já validada; `null` usa o emblema padrão. */
  imagem: string | null;
  raridade: Raridade;
  /** O critério em palavras. */
  criterio: string;
  manual: boolean;
  conquistada: boolean;
  /** `YYYY-MM-DD` (dia da conquista). */
  conquistadaEm: string | null;
  /** Conquistada AGORA, nesta consulta (a tela comemora). */
  nova: boolean;
  atual: number | null;
  alvo: number;
  percentual: number;
  gasRecompensa: number;
}

export interface MedalhasDoAluno {
  lista: MedalhaDoAluno[];
  conquistadas: number;
  total: number;
}

const paraDef = (l: Linha): MedalhaDef => ({
  id: String(l["id"]),
  codigo: String(l["codigo"]),
  nome: String(l["nome"]),
  descricao: String(l["descricao"]),
  icone: String(l["icone"] ?? "medal"),
  imagem: l["imagem"] ? String(l["imagem"]) : null,
  raridade: l["raridade"] as Raridade,
  criterio_tipo: l["criterio_tipo"],
  criterio_valor: Number(l["criterio_valor"]),
  perfil: l["perfil"],
  gas_recompensa: Number(l["gas_recompensa"] ?? 0),
  ativa: l["ativa"] !== false,
  ordem: Number(l["ordem"] ?? 100),
});

/** GÁS da recompensa (se houver). Chave única por aluno+medalha: repetir nunca credita duas vezes. Falha só vira log. */
async function creditarRecompensa(
  supabase: SupabaseClient,
  studentId: string,
  d: MedalhaDef,
): Promise<void> {
  if (d.gas_recompensa <= 0) return;
  const { error } = await supabase.rpc("creditar_gas", {
    _student: studentId,
    _origem: "medalha",
    _quantidade: d.gas_recompensa,
    _chave: `medalha:${d.id}:${studentId}`,
    _descricao: `Medalha: ${d.nome}`,
    _referencia: d.id,
  });
  if (error)
    console.error(
      `[quest-medalhas] não creditou o GÁS da medalha ${d.id} ao aluno ${studentId}:`,
      error,
    );
}

async function contar(
  consulta: PromiseLike<{ count: number | null; error: unknown }>,
): Promise<number> {
  const r = await consulta;
  if (r.error) {
    if (tabelaAusente(r.error)) return 0;
    throw r.error;
  }
  return r.count ?? 0;
}

/**
 * Medalhas de UM aluno: concede as que ele acabou de merecer e devolve o quadro completo (conquistadas e bloqueadas, com progresso).
 * `null` quando a migration das medalhas ainda não foi aplicada (a tela mostra "em breve"). `datas` são as presenças do aluno.
 */
export async function medalhasDoAluno(deps: {
  supabase: SupabaseClient;
  studentId: string;
  tipo: "kids" | "adulto";
  datas: readonly string[];
}): Promise<MedalhasDoAluno | null> {
  const { supabase, studentId, tipo, datas } = deps;

  const catalogo = await supabase.from("quest_medalhas").select("*").order("ordem").order("nome");
  if (catalogo.error) {
    if (tabelaAusente(catalogo.error)) return null;
    throw catalogo.error;
  }
  const defs = ((catalogo.data ?? []) as Linha[]).map(paraDef);

  const feitas = await supabase
    .from("quest_conquistas")
    .select("medalha_id, conquistada_em")
    .eq("student_id", studentId);
  if (feitas.error) throw feitas.error;
  const conquistadasEm = new Map<string, string>();
  for (const c of (feitas.data ?? []) as Linha[])
    conquistadasEm.set(String(c["medalha_id"]), String(c["conquistada_em"]).slice(0, 10));

  const estatisticas: EstatisticasDoAluno = {
    presencasTotal: datas.length,
    maiorSequenciaSemanas: maiorSequenciaDeSemanas(datas),
    melhorMes: melhorMesDePresencas(datas),
    desafiosAprovados: await contar(
      supabase
        .from("quest_desafios")
        .select("id", { count: "exact", head: true })
        .eq("student_id", studentId)
        .eq("status", "aprovado"),
    ),
    // Registros de grau/faixa de verdade: a Branca sem grau é só o começo, não conta.
    graduacoes: await contar(
      supabase
        .from("graduations")
        .select("id", { count: "exact", head: true })
        .eq("student_id", studentId)
        .or("degree.gt.0,belt.neq.branca"),
    ),
  };

  const novas = new Set<string>();
  const merecidas = medalhasParaConceder(defs, estatisticas, new Set(conquistadasEm.keys()), tipo);
  if (merecidas.length > 0) {
    try {
      // GÁS primeiro (idempotente por chave): se a gravação da conquista falhar, a próxima abertura tenta de novo sem creditar em dobro.
      for (const d of merecidas) await creditarRecompensa(supabase, studentId, d);
      const gravadas = await supabase
        .from("quest_conquistas")
        .upsert(
          merecidas.map((d) => ({ student_id: studentId, medalha_id: d.id, origem: "automatica" })),
          { onConflict: "student_id,medalha_id", ignoreDuplicates: true },
        )
        .select("medalha_id, conquistada_em");
      if (gravadas.error) throw gravadas.error;
      for (const g of (gravadas.data ?? []) as Linha[]) {
        novas.add(String(g["medalha_id"]));
        conquistadasEm.set(String(g["medalha_id"]), String(g["conquistada_em"]).slice(0, 10));
      }
    } catch (e) {
      // Falha ao conceder nunca derruba a tela: o quadro sai como estava e a próxima abertura tenta de novo.
      console.error(`[quest-medalhas] falha ao conceder medalhas ao aluno ${studentId}:`, e);
    }
  }

  const lista: MedalhaDoAluno[] = defs
    .filter((d) => conquistadasEm.has(d.id) || (d.ativa && medalhaValeParaPerfil(d, tipo)))
    .map((d) => {
      const conquistada = conquistadasEm.has(d.id);
      const p = progressoDaMedalha(d, estatisticas);
      return {
        id: d.id,
        nome: d.nome,
        descricao: d.descricao,
        icone: d.icone,
        imagem: imagemSegura(d.imagem),
        raridade: d.raridade,
        criterio: textoDoCriterio(d.criterio_tipo, d.criterio_valor),
        manual: d.criterio_tipo === "manual",
        conquistada,
        conquistadaEm: conquistadasEm.get(d.id) ?? null,
        nova: novas.has(d.id),
        atual: conquistada ? p.alvo : p.atual,
        alvo: p.alvo,
        percentual: conquistada ? 100 : p.percentual,
        gasRecompensa: d.gas_recompensa,
      };
    });

  return { lista, conquistadas: lista.filter((m) => m.conquistada).length, total: lista.length };
}

export type ResultadoConcessao =
  | { ok: true; jaTinha: boolean; medalha: string }
  | { ok: false; motivo: "medalha_nao_encontrada" | "medalha_inativa" | "aluno_nao_encontrado" };

/**
 * A equipe concede uma medalha a um aluno (ex.: participação em evento). O chamador confere que é administração. Idempotente:
 * conceder de novo devolve `jaTinha` e não duplica nem credita GÁS outra vez. Fica gravado quem concedeu (`concedida_por`).
 */
export async function concederMedalhaManual(deps: {
  supabase: SupabaseClient;
  studentId: string;
  medalhaId: string;
  concedidaPor: string;
}): Promise<ResultadoConcessao> {
  const { supabase, studentId, medalhaId, concedidaPor } = deps;

  const m = await supabase.from("quest_medalhas").select("*").eq("id", medalhaId).maybeSingle();
  if (m.error) throw m.error;
  if (!m.data) return { ok: false, motivo: "medalha_nao_encontrada" };
  const def = paraDef(m.data as Linha);
  if (!def.ativa) return { ok: false, motivo: "medalha_inativa" };

  const a = await supabase.from("students").select("id").eq("id", studentId).maybeSingle();
  if (a.error) throw a.error;
  if (!a.data) return { ok: false, motivo: "aluno_nao_encontrado" };

  await creditarRecompensa(supabase, studentId, def);
  const g = await supabase
    .from("quest_conquistas")
    .upsert(
      {
        student_id: studentId,
        medalha_id: medalhaId,
        origem: "manual",
        concedida_por: concedidaPor,
      },
      { onConflict: "student_id,medalha_id", ignoreDuplicates: true },
    )
    .select("medalha_id");
  if (g.error) throw g.error;
  return { ok: true, jaTinha: ((g.data ?? []) as Linha[]).length === 0, medalha: def.nome };
}
