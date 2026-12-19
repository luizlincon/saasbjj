import type { SupabaseClient } from "@supabase/supabase-js";
import { tabelaAusente } from "@/lib/checkmat-quest";
import {
  itensSorteaveis,
  numerosParaLiberar,
  proximaMeta,
  sortearItem,
  SLOTS,
  type ItemNoBau,
  type Slot,
} from "@/lib/quest-baus";
import { imagemSegura, type Raridade } from "@/lib/quest-medalhas";
import { alunosDoUsuario } from "./frequencia.server";

/**
 * Baús do FlowFight Quest (Fase 6). O cliente é o de serviço: o escopo ao aluno é feito pelo chamador (`alunosDoUsuario`).
 * Baús são liberados por MARCOS de GÁS e não gastam GÁS. Abrir é atômico no banco (`abrir_bau`): o item entra na coleção e o baú é
 * marcado como aberto na mesma transação, então falha de conexão nunca consome o baú sem entregar. Itens são cosméticos: nada aqui
 * toca em faixa, grau, graduação, presença ou cobrança.
 */

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Linha = Record<string, any>;

export interface ItemRevelado {
  id: string;
  nome: string;
  slot: Slot;
  raridade: Raridade;
  icone: string;
  imagem: string | null;
  /** Código estável do item (identifica o desenho vetorial no Gorila). */
  codigo: string;
  /** PNG transparente 441×720 que substitui o desenho vetorial; `null` usa o desenho do aplicativo. */
  camada: string | null;
}

export interface BauDoAluno {
  id: string;
  categoria: string;
  raridade: Raridade;
  origem: "marco" | "manual";
  /** `YYYY-MM-DD`. */
  liberadoEm: string;
  /** Liberado AGORA, nesta consulta. */
  novo: boolean;
}

export interface ProximoMarco {
  categoriaId: string;
  categoria: string;
  raridade: Raridade;
  metaGas: number;
  faltam: number;
  percentual: number;
  /** Meta batida, mas há baús fechados demais guardados: abra um para liberar o próximo. */
  cheio: boolean;
}

export interface ItemDaColecao extends ItemRevelado {
  obtido: boolean;
  obtidoEm: string | null;
  /** Já está na coleção, mas o aluno ainda não viu a revelação (a resposta pode ter se perdido). */
  naoRevelado: boolean;
}

export interface AberturaPendente {
  bauId: string;
  categoria: string;
  raridade: Raridade;
  item: ItemRevelado | null;
  gasConsolo: number;
}

export interface RecompensasDoAluno {
  /** Baús fechados, prontos para abrir. */
  baus: BauDoAluno[];
  proximos: ProximoMarco[];
  colecao: ItemDaColecao[];
  obtidos: number;
  totalItens: number;
  /** Baús já abertos cuja revelação o aluno ainda não viu. */
  pendentes: AberturaPendente[];
  historico: Array<{ data: string; categoria: string; item: string | null; gasConsolo: number }>;
  /** Peça equipada no Gorila por tipo (id do item). Só entram itens que o aluno tem. */
  equipados: Partial<Record<Slot, string>>;
  /** `false` enquanto a migration da personalização não foi aplicada (o botão Personalizar fica escondido). */
  podePersonalizar: boolean;
}

const dia = (v: unknown) => String(v).slice(0, 10);

const paraItem = (l: Linha): ItemRevelado => ({
  id: String(l["id"]),
  nome: String(l["nome"]),
  slot: l["slot"] as Slot,
  raridade: l["raridade"] as Raridade,
  icone: String(l["icone"] ?? "star"),
  imagem: imagemSegura(l["imagem"] ? String(l["imagem"]) : null),
  codigo: String(l["codigo"] ?? ""),
  camada: imagemSegura(l["camada_imagem"] ? String(l["camada_imagem"]) : null),
});

const ordemDoSlot = (s: Slot) => SLOTS.indexOf(s);

/**
 * Baús e coleção de UM aluno: libera os baús cujo marco de GÁS foi batido (idempotente, no máximo `max_guardados` fechados por
 * categoria) e devolve o quadro. `saldo` é o GÁS acumulado do aluno. `null` se a migration dos baús ainda não foi aplicada.
 */
export async function recompensasDoAluno(deps: {
  supabase: SupabaseClient;
  studentId: string;
  saldo: number;
}): Promise<RecompensasDoAluno | null> {
  const { supabase, studentId, saldo } = deps;

  const cats = await supabase.from("quest_bau_categorias").select("*").order("ordem");
  if (cats.error) {
    if (tabelaAusente(cats.error)) return null;
    throw cats.error;
  }
  const [itensR, bausR, donosR] = await Promise.all([
    supabase.from("quest_itens").select("*").order("ordem"),
    supabase.from("quest_baus").select("*").eq("student_id", studentId),
    supabase
      .from("quest_itens_aluno")
      .select("item_id, obtido_em, bau_id")
      .eq("student_id", studentId),
  ]);
  for (const r of [itensR, bausR, donosR]) if (r.error) throw r.error;

  // O que o aluno equipou no Gorila (Fase 7). Sem a migration da personalização, segue sem acessórios e esconde o botão Personalizar.
  const equipadosR = await supabase
    .from("quest_itens_equipados")
    .select("slot, item_id")
    .eq("student_id", studentId);
  let podePersonalizar = true;
  if (equipadosR.error) {
    if (!tabelaAusente(equipadosR.error)) throw equipadosR.error;
    podePersonalizar = false;
  }

  const categorias = (cats.data ?? []) as Linha[];
  const catPorId = new Map(categorias.map((c) => [String(c["id"]), c]));
  const itens = (itensR.data ?? []) as Linha[];
  const itemPorId = new Map(itens.map((i) => [String(i["id"]), i]));
  const baus: Linha[] = [...((bausR.data ?? []) as Linha[])];
  const donos = new Map(((donosR.data ?? []) as Linha[]).map((d) => [String(d["item_id"]), d]));

  // Libera os baús cujo marco foi batido. Falhar aqui nunca derruba a tela: o quadro sai como estava e a próxima abertura tenta de novo.
  const novos = new Set<string>();
  try {
    const linhas: Array<{
      student_id: string;
      categoria_id: string;
      numero: number;
      origem: "marco";
    }> = [];
    for (const c of categorias) {
      if (c["ativa"] === false || !c["intervalo_gas"]) continue;
      const doMarco = baus.filter(
        (b) => String(b["categoria_id"]) === String(c["id"]) && b["origem"] === "marco",
      );
      const numeros = numerosParaLiberar({
        intervalo: Number(c["intervalo_gas"]),
        saldo,
        existentes: new Set(doMarco.map((b) => Number(b["numero"]))),
        fechados: doMarco.filter((b) => !b["aberto_em"]).length,
        maxGuardados: Number(c["max_guardados"]),
      });
      for (const numero of numeros)
        linhas.push({
          student_id: studentId,
          categoria_id: String(c["id"]),
          numero,
          origem: "marco",
        });
    }
    if (linhas.length > 0) {
      const gravados = await supabase
        .from("quest_baus")
        .upsert(linhas, { onConflict: "student_id,categoria_id,numero", ignoreDuplicates: true })
        .select("*");
      if (gravados.error) throw gravados.error;
      for (const g of (gravados.data ?? []) as Linha[]) {
        baus.push(g);
        novos.add(String(g["id"]));
      }
    }
  } catch (e) {
    console.error(`[quest-baus] falha ao liberar baús do aluno ${studentId}:`, e);
  }

  const dadosDoItem = (id: unknown): ItemRevelado | null => {
    const i = id ? itemPorId.get(String(id)) : undefined;
    return i ? paraItem(i) : null;
  };
  const ordemCat = (id: unknown) => Number(catPorId.get(String(id))?.["ordem"] ?? 0);

  const fechados: BauDoAluno[] = baus
    .filter((b) => !b["aberto_em"])
    .sort(
      (a, b) =>
        ordemCat(a["categoria_id"]) - ordemCat(b["categoria_id"]) ||
        Number(a["numero"] ?? 0) - Number(b["numero"] ?? 0) ||
        String(a["liberado_em"]).localeCompare(String(b["liberado_em"])),
    )
    .map((b) => {
      const c = catPorId.get(String(b["categoria_id"]));
      return {
        id: String(b["id"]),
        categoria: String(c?.["nome"] ?? "Baú"),
        raridade: (c?.["raridade"] ?? "bronze") as Raridade,
        origem: b["origem"] as "marco" | "manual",
        liberadoEm: dia(b["liberado_em"]),
        novo: novos.has(String(b["id"])),
      };
    });

  const proximos: ProximoMarco[] = [];
  for (const c of categorias) {
    if (c["ativa"] === false || !c["intervalo_gas"]) continue;
    const existentes = new Set(
      baus
        .filter((b) => String(b["categoria_id"]) === String(c["id"]) && b["origem"] === "marco")
        .map((b) => Number(b["numero"])),
    );
    const m = proximaMeta({ intervalo: Number(c["intervalo_gas"]), saldo, existentes });
    if (m)
      proximos.push({
        categoriaId: String(c["id"]),
        categoria: String(c["nome"]),
        raridade: c["raridade"] as Raridade,
        metaGas: m.metaGas,
        faltam: m.faltam,
        percentual: m.percentual,
        cheio: m.cheio,
      });
  }

  const bauPorId = new Map(baus.map((b) => [String(b["id"]), b]));
  const naoRevelados = new Set(
    baus.filter((b) => b["aberto_em"] && !b["revelado_em"]).map((b) => String(b["id"])),
  );
  const colecao: ItemDaColecao[] = itens
    .filter((i) => i["ativo"] !== false || donos.has(String(i["id"])))
    .map((i) => {
      const dono = donos.get(String(i["id"]));
      return {
        ...paraItem(i),
        obtido: !!dono,
        obtidoEm: dono ? dia(dono["obtido_em"]) : null,
        naoRevelado: !!dono && !!dono["bau_id"] && naoRevelados.has(String(dono["bau_id"])),
      };
    })
    .sort((a, b) => ordemDoSlot(a.slot) - ordemDoSlot(b.slot));

  const abertos = baus
    .filter((b) => b["aberto_em"])
    .sort((a, b) => String(b["aberto_em"]).localeCompare(String(a["aberto_em"])));
  const pendentes: AberturaPendente[] = abertos
    .filter((b) => !b["revelado_em"])
    .map((b) => ({
      bauId: String(b["id"]),
      categoria: String(catPorId.get(String(b["categoria_id"]))?.["nome"] ?? "Baú"),
      raridade: (catPorId.get(String(b["categoria_id"]))?.["raridade"] ?? "bronze") as Raridade,
      item: dadosDoItem(b["item_id"]),
      gasConsolo: Number(b["gas_consolo"] ?? 0),
    }));

  return {
    baus: fechados,
    proximos,
    colecao,
    obtidos: colecao.filter((i) => i.obtido).length,
    totalItens: colecao.length,
    pendentes,
    historico: abertos.slice(0, 10).map((b) => ({
      data: dia(b["aberto_em"]),
      categoria: String(catPorId.get(String(b["categoria_id"]))?.["nome"] ?? "Baú"),
      item: itemPorId.get(String(b["item_id"]))?.["nome"] ?? null,
      gasConsolo: Number(b["gas_consolo"] ?? 0),
    })),
    // Só vale equipado de item que o aluno realmente tem e do tipo certo (o banco já garante; aqui é a segunda barreira).
    equipados: Object.fromEntries(
      ((equipadosR.data ?? []) as Linha[])
        .filter((e) => {
          const i = itemPorId.get(String(e["item_id"]));
          return !!i && donos.has(String(e["item_id"])) && i["slot"] === e["slot"];
        })
        .map((e) => [String(e["slot"]), String(e["item_id"])]),
    ) as Partial<Record<Slot, string>>,
    podePersonalizar,
  };
}

export type ResultadoAbertura =
  | {
      ok: true;
      jaAberto: boolean;
      categoria: string;
      raridade: Raridade;
      item: ItemRevelado | null;
      gasConsolo: number;
    }
  | { ok: false; motivo: "nao_encontrado" | "indisponivel" };

/** Quantas vezes tentar de novo quando outro baú aberto ao mesmo tempo levou o item sorteado (ou o último que sobrava). */
const TENTATIVAS = 4;

/**
 * Abre UM baú do aluno. O item é sorteado aqui no servidor (por peso, entre os que o aluno ainda não tem) e a gravação é uma única
 * função atômica do banco. Repetir a chamada (clique duplo, resposta perdida) devolve o resultado da abertura que já aconteceu
 * (`jaAberto`), sem sortear nem entregar de novo.
 */
export async function abrirBau(deps: {
  supabase: SupabaseClient;
  studentId: string;
  bauId: string;
  aleatorio?: (() => number) | undefined;
}): Promise<ResultadoAbertura> {
  const { supabase, studentId, bauId } = deps;

  const lerBau = async () => {
    const r = await supabase
      .from("quest_baus")
      .select("*")
      .eq("id", bauId)
      .eq("student_id", studentId)
      .maybeSingle();
    if (r.error) throw r.error;
    return r.data as Linha | null;
  };
  const lerCategoria = async (id: unknown) => {
    const r = await supabase.from("quest_bau_categorias").select("*").eq("id", id).maybeSingle();
    if (r.error) throw r.error;
    return r.data as Linha | null;
  };
  const resultadoDoBau = async (b: Linha, jaAberto: boolean): Promise<ResultadoAbertura> => {
    const c = await lerCategoria(b["categoria_id"]);
    let item: ItemRevelado | null = null;
    if (b["item_id"]) {
      const i = await supabase.from("quest_itens").select("*").eq("id", b["item_id"]).maybeSingle();
      if (i.error) throw i.error;
      item = i.data ? paraItem(i.data as Linha) : null;
    }
    return {
      ok: true,
      jaAberto,
      categoria: String(c?.["nome"] ?? "Baú"),
      raridade: (c?.["raridade"] ?? "bronze") as Raridade,
      item,
      gasConsolo: Number(b["gas_consolo"] ?? 0),
    };
  };

  const bau = await lerBau();
  if (!bau) return { ok: false, motivo: "nao_encontrado" };
  if (bau["aberto_em"]) return resultadoDoBau(bau, true);

  const pool = await supabase
    .from("quest_bau_itens")
    .select("item_id, peso, quest_itens(ativo)")
    .eq("categoria_id", bau["categoria_id"]);
  if (pool.error) throw pool.error;
  const doBau: ItemNoBau[] = ((pool.data ?? []) as Linha[])
    .filter((p) => p["quest_itens"]?.["ativo"] !== false)
    .map((p) => ({ id: String(p["item_id"]), peso: Number(p["peso"]) }));

  for (let tentativa = 0; tentativa < TENTATIVAS; tentativa += 1) {
    const donos = await supabase
      .from("quest_itens_aluno")
      .select("item_id")
      .eq("student_id", studentId);
    if (donos.error) throw donos.error;
    const sorteado = sortearItem(
      itensSorteaveis(
        doBau,
        new Set(((donos.data ?? []) as Linha[]).map((d) => String(d["item_id"]))),
      ),
      deps.aleatorio,
    );

    const r = await supabase.rpc("abrir_bau", {
      _student: studentId,
      _bau: bauId,
      _item: sorteado,
    });
    if (r.error) throw r.error;
    switch (r.data) {
      case "ok": {
        const aberto = await lerBau();
        return aberto ? resultadoDoBau(aberto, false) : { ok: false, motivo: "nao_encontrado" };
      }
      case "ja_aberto": {
        const aberto = await lerBau();
        return aberto ? resultadoDoBau(aberto, true) : { ok: false, motivo: "nao_encontrado" };
      }
      case "item_repetido":
      case "ainda_ha_itens":
        continue; // a coleção mudou entre o sorteio e a gravação: sorteia de novo
      case "nao_encontrado":
        return { ok: false, motivo: "nao_encontrado" };
      default:
        return { ok: false, motivo: "indisponivel" };
    }
  }
  return { ok: false, motivo: "indisponivel" };
}

/** O aluno viu a revelação. Só visual (o item já estava na coleção); repetir não faz mal. */
export async function revelarBau(deps: {
  supabase: SupabaseClient;
  studentId: string;
  bauId: string;
}): Promise<boolean> {
  const r = await deps.supabase.rpc("revelar_bau", { _student: deps.studentId, _bau: deps.bauId });
  if (r.error) throw r.error;
  return r.data === true;
}

/** O baú precisa ser de um aluno do próprio usuário ou de um dependente dele; devolve o aluno, ou `null` (sem revelar se o baú existe). */
async function alunoDoBauDoUsuario(
  supabase: SupabaseClient,
  userId: string,
  bauId: string,
): Promise<string | null> {
  const b = await supabase.from("quest_baus").select("student_id").eq("id", bauId).maybeSingle();
  if (b.error) throw b.error;
  if (!b.data) return null;
  const studentId = String((b.data as Linha)["student_id"]);
  const alunos = await alunosDoUsuario({ supabase, userId });
  return alunos.some((a) => a.id === studentId) ? studentId : null;
}

export async function abrirBauDoUsuario(deps: {
  supabase: SupabaseClient;
  userId: string;
  bauId: string;
}): Promise<ResultadoAbertura> {
  const studentId = await alunoDoBauDoUsuario(deps.supabase, deps.userId, deps.bauId);
  if (!studentId) return { ok: false, motivo: "nao_encontrado" };
  return abrirBau({ supabase: deps.supabase, studentId, bauId: deps.bauId });
}

export async function revelarBauDoUsuario(deps: {
  supabase: SupabaseClient;
  userId: string;
  bauId: string;
}): Promise<boolean> {
  const studentId = await alunoDoBauDoUsuario(deps.supabase, deps.userId, deps.bauId);
  if (!studentId) return false;
  return revelarBau({ supabase: deps.supabase, studentId, bauId: deps.bauId });
}

export type ResultadoConcessaoDeBau =
  | { ok: true; categoria: string }
  | {
      ok: false;
      motivo: "categoria_nao_encontrada" | "categoria_inativa" | "aluno_nao_encontrado";
    };

/**
 * A equipe concede um baú (ex.: Baú Especial de um evento). O chamador confere que é administração. Cada chamada concede UM baú;
 * fica gravado quem concedeu (`concedido_por`).
 */
export async function concederBauManual(deps: {
  supabase: SupabaseClient;
  studentId: string;
  categoriaId: string;
  concedidoPor: string;
}): Promise<ResultadoConcessaoDeBau> {
  const { supabase } = deps;
  const c = await supabase
    .from("quest_bau_categorias")
    .select("*")
    .eq("id", deps.categoriaId)
    .maybeSingle();
  if (c.error) throw c.error;
  if (!c.data) return { ok: false, motivo: "categoria_nao_encontrada" };
  if ((c.data as Linha)["ativa"] === false) return { ok: false, motivo: "categoria_inativa" };

  const a = await supabase.from("students").select("id").eq("id", deps.studentId).maybeSingle();
  if (a.error) throw a.error;
  if (!a.data) return { ok: false, motivo: "aluno_nao_encontrado" };

  const g = await supabase.from("quest_baus").insert({
    student_id: deps.studentId,
    categoria_id: deps.categoriaId,
    origem: "manual",
    concedido_por: deps.concedidoPor,
  });
  if (g.error) throw g.error;
  return { ok: true, categoria: String((c.data as Linha)["nome"]) };
}
