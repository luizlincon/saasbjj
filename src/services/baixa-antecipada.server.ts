import type { SupabaseClient } from "@supabase/supabase-js";
import { rotuloCompetencia } from "@/lib/mensalidades";
import {
  assinaturaDosAlvos,
  BaixaAntecipadaError,
  planejarBaixaDeMeses,
  totalDosAlvos,
  type AlvoDaBaixa,
  type CobrancaDaMatricula,
  type PlanoDaBaixa,
} from "@/lib/baixa-antecipada";
import { baixarCobrancaManual, type AsaasBaixa, type FormaBaixa } from "@/services/baixa-manual.server";

/**
 * Baixa de vários meses de uma vez (6 ou 12 meses pagos adiantado FORA do Asaas). O desenho tem três travas:
 *  1. PRÉVIA e EXECUÇÃO usam o mesmo cálculo (`planejarBaixaDeMeses`); a execução recebe a assinatura dos meses que o usuário viu e
 *     se recusa se, na hora de gravar, o plano for outro (o gerador criou uma cobrança no meio, outro admin mexeu...).
 *  2. Cada mês é independente e IDEMPOTENTE: mês que já estava pago é pulado, nunca duplicado (índice único matrícula + vencimento);
 *     falha de um mês vira item de `falhas` e não desfaz nem impede os outros; repetir a operação termina o que faltou.
 *  3. Mês que já existe em aberto passa pela MESMA baixa manual de sempre (encerra no Asaas, grava a forma, reavalia aluno/matrícula);
 *     mês que ainda não existe é só registrado como pago, sem criar cobrança no Asaas.
 */

type Linha = Record<string, any>;

export interface MatriculaDaBaixa {
  id: string;
  studentId: string;
  plano: string;
  valorMensal: number;
  diaVencimento: number;
}

export interface PreviaDaBaixa extends PlanoDaBaixa {
  matricula: MatriculaDaBaixa;
  assinatura: string;
  total: number;
}

const ABERTAS_E_PAGAS = ["pendente", "vencido", "pago", "cancelado", "estornado"];

/** Lê a matrícula e as cobranças e monta o plano. Recusa o que não é seguro baixar por aqui. */
export async function montarPrevia(supabase: SupabaseClient, enrollmentId: string, meses: number): Promise<PreviaDaBaixa> {
  const { data: m, error } = await supabase
    .from("enrollments")
    .select("id, student_id, status, due_day, monthly_amount, end_date, pix_automatic_status, pix_automatic_authorization_id, plans(name)")
    .eq("id", enrollmentId)
    .maybeSingle();
  if (error) throw error;
  if (!m) throw new BaixaAntecipadaError("Matrícula não encontrada.");
  const mat = m as Linha;
  if (mat["status"] !== "ativa") throw new BaixaAntecipadaError("Só dá para dar baixa em vários meses numa matrícula ativa.");
  if (["ativa", "aguardando"].includes(String(mat["pix_automatic_status"])) || mat["pix_automatic_authorization_id"]) {
    throw new BaixaAntecipadaError(
      "Esta matrícula usa Pix Automático: o banco do aluno ainda poderia debitar. Troque a forma de pagamento antes de dar baixa em vários meses.",
    );
  }

  const { data: lista, error: eLista } = await supabase
    .from("charges")
    .select("id, due_date, status, amount, product_id, description, notes, cancelada_por_trava")
    .eq("enrollment_id", enrollmentId)
    .in("status", ABERTAS_E_PAGAS);
  if (eLista) throw eLista;
  const cobrancas = ((lista ?? []) as Linha[]).map((c) => ({
    id: String(c["id"]),
    due_date: String(c["due_date"]),
    status: String(c["status"]),
    amount: Number(c["amount"]),
    product_id: (c["product_id"] as string | null) ?? null,
    description: (c["description"] as string | null) ?? null,
    notes: (c["notes"] as string | null) ?? null,
    cancelada_por_trava: (c["cancelada_por_trava"] as boolean | null) ?? false,
  })) as CobrancaDaMatricula[];

  const abertas = cobrancas.filter((c) => c.status === "pendente" || c.status === "vencido");
  if (abertas.length > 0) {
    const { data: grupos, error: eGrupo } = await supabase
      .from("pagamentos_agrupados_itens")
      .select("charge_id")
      .in("charge_id", abertas.map((c) => c.id))
      .eq("ativo", true);
    if (eGrupo) throw eGrupo;
    const emGrupo = new Set(((grupos ?? []) as Linha[]).map((g) => String(g["charge_id"])));
    for (const c of cobrancas) c.em_grupo = emGrupo.has(c.id);
  }

  const plano = planejarBaixaDeMeses({
    cobrancas,
    diaVencimento: Number(mat["due_day"]),
    valorMensal: Number(mat["monthly_amount"]),
    meses,
    fimDaMatricula: (mat["end_date"] as string | null) ?? null,
  });
  return {
    ...plano,
    matricula: {
      id: String(mat["id"]),
      studentId: String(mat["student_id"]),
      plano: String((mat["plans"] as Linha | null)?.["name"] ?? "Plano"),
      valorMensal: Number(mat["monthly_amount"]),
      diaVencimento: Number(mat["due_day"]),
    },
    assinatura: assinaturaDosAlvos(plano.alvos),
    total: totalDosAlvos(plano.alvos),
  };
}

export interface EntradaBaixaDeMeses {
  enrollmentId: string;
  meses: number;
  forma: FormaBaixa;
  /** Dia em que o dinheiro entrou (`YYYY-MM-DD`). */
  pagoEm: string;
  usuarioId: string;
  /** Assinatura dos meses que o usuário viu na prévia. */
  assinatura: string;
}

export interface DepsBaixaDeMeses {
  supabase: SupabaseClient;
  asaas: AsaasBaixa;
  ativar: (chargeId: string) => Promise<unknown>;
  agora?: Date | undefined;
  /** Gera o id do lote (testável). */
  novoLote?: (() => string) | undefined;
}

export interface ResultadoDaBaixaDeMeses {
  lote: string;
  /** Meses encerrados (cobrança que existia em aberto). */
  encerradas: number;
  /** Meses registrados como pagos sem cobrança no Asaas (ainda não existiam). */
  registradas: number;
  /** Meses que já estavam pagos quando a operação chegou neles (repetição). */
  jaPagas: number;
  falhas: { dueDate: string; erro: string }[];
}

/** Erro do Supabase é um objeto simples (não `Error`) com `message`. */
const mensagemDe = (e: unknown) => (e instanceof Error ? e.message : typeof (e as { message?: unknown })?.message === "string" ? String((e as { message: string }).message) : "erro");

export async function baixarMesesAntecipado(e: EntradaBaixaDeMeses, deps: DepsBaixaDeMeses): Promise<ResultadoDaBaixaDeMeses> {
  const { supabase } = deps;
  const previa = await montarPrevia(supabase, e.enrollmentId, e.meses);
  if (previa.assinatura !== e.assinatura) {
    throw new BaixaAntecipadaError("Os meses mudaram desde que você abriu a tela (outra cobrança foi criada ou paga). Confira a lista de novo e confirme.");
  }

  const lote = (deps.novoLote ?? (() => globalThis.crypto.randomUUID()))();
  const agora = (deps.agora ?? new Date()).toISOString();
  const nota = `Pago adiantado fora do Asaas (${e.meses} ${e.meses === 1 ? "mês" : "meses"}), lote ${lote}.`;
  const resultado: ResultadoDaBaixaDeMeses = { lote, encerradas: 0, registradas: 0, jaPagas: 0, falhas: [] };

  const encerrar = async (chargeId: string) => {
    await baixarCobrancaManual(
      { chargeId, forma: e.forma, pagoEm: e.pagoEm, usuarioId: e.usuarioId },
      { supabase, asaas: deps.asaas, ativar: deps.ativar, ...(deps.agora ? { agora: deps.agora } : {}) },
    );
    // Marca o lote na cobrança (melhor esforço: a baixa já está feita e auditada pela própria baixa manual).
    await supabase.from("charges").update({ notes: nota }).eq("id", chargeId);
    resultado.encerradas++;
  };

  const registrar = async (a: AlvoDaBaixa) => {
    const { error } = await supabase.from("charges").insert({
      student_id: previa.matricula.studentId,
      enrollment_id: previa.matricula.id,
      amount: a.amount,
      paid_amount: a.amount,
      due_date: a.dueDate,
      status: "pago",
      payment_method: e.forma,
      paid_at: `${e.pagoEm}T12:00:00-03:00`,
      description: `Mensalidade ${rotuloCompetencia(a.dueDate)} - ${previa.matricula.plano}`,
      origin: "admin",
      created_by: e.usuarioId,
      notes: nota,
      payment_log: {
        prepaid_external: true,
        lote,
        manual_receipt_by: e.usuarioId,
        received_at: agora,
        paid_on: e.pagoEm,
        informed_method: e.forma,
      },
    });
    if (!error) {
      resultado.registradas++;
      return;
    }
    // 23505 = o gerador (ou outra baixa) criou este mês no meio do caminho: trata a cobrança que ficou, nunca duplica.
    if ((error as { code?: string }).code !== "23505") throw error;
    const { data: existente, error: eLer } = await supabase
      .from("charges")
      .select("id, status")
      .eq("enrollment_id", previa.matricula.id)
      .eq("due_date", a.dueDate)
      .is("product_id", null)
      .maybeSingle();
    if (eLer || !existente) throw new BaixaAntecipadaError("o mês já existia e não consegui reler a cobrança");
    const ex = existente as Linha;
    if (ex["status"] === "pago") {
      resultado.jaPagas++;
      return;
    }
    if (ex["status"] === "pendente" || ex["status"] === "vencido") {
      await encerrar(String(ex["id"]));
      return;
    }
    throw new BaixaAntecipadaError(`o mês já existe como "${String(ex["status"])}" e não pode ser baixado`);
  };

  // Em ordem de vencimento: a 1ª baixa reavalia o aluno/matrícula (ativação), as seguintes só encerram o mês.
  for (const a of previa.alvos) {
    try {
      if (a.chargeId) await encerrar(a.chargeId);
      else await registrar(a);
    } catch (err) {
      console.error("[baixa-antecipada] falha no mês", a.dueDate, err);
      resultado.falhas.push({ dueDate: a.dueDate, erro: mensagemDe(err).slice(0, 160) });
    }
  }
  return resultado;
}
