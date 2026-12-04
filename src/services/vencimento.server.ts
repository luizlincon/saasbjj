import type { SupabaseClient } from "@supabase/supabase-js";
import { PREFIXO_TAXA_MATRICULA } from "@/lib/billing";
import { planejarMudancaDeVencimento, statusAposMudar, VencimentoError, type EscopoVencimento } from "@/lib/vencimento";

/**
 * Mudança de vencimento (administração): a data muda no Asaas (o PIX/fatura que o cliente já tem continua valendo, só com a data
 * nova) e no sistema. Duas opções: só esta mensalidade, ou esta e as futuras (muda o dia de vencimento da matrícula e as mensalidades
 * já criadas). As regras estão em `lib/vencimento.ts`; aqui só a ordem das gravações e o que pode falhar no meio.
 *
 * Ordem segura: a mensalidade escolhida primeiro (se falhar, NADA mudou); depois o dia da matrícula; depois as futuras, uma a uma
 * (falha de uma não desfaz as outras: volta no resultado). Cada cobrança vai primeiro ao Asaas e só então ao banco; se o banco
 * recusar, a data volta no Asaas.
 *
 * Pix Automático (ativo ou aguardando): recusado. O débito é agendado no banco do aluno para a data original.
 */

export interface DepsVencimento {
  supabase: SupabaseClient;
  asaas: { updatePayment: (id: string, d: { dueDate: string }) => Promise<unknown> };
  /** Reavalia a situação financeira do aluno (a vencida que ganhou prazo pode deixá-lo em dia). */
  saude: (studentId: string) => Promise<{ is_regular: boolean }>;
  /** Hoje em Brasília, `YYYY-MM-DD`. */
  hoje: string;
}

export interface ResultadoVencimento {
  alteradas: number;
  novoDia: number | null;
  /** Mensalidades futuras que ficaram como estavam, com o motivo. */
  puladas: { due_date: string; motivo: string }[];
  /** Falhas no meio do caminho (Asaas ou banco). A primeira falha da mensalidade escolhida lança em vez de entrar aqui. */
  falhas: string[];
}

type Linha = Record<string, any>;
const ABERTAS = ["pendente", "vencido"];

export async function alterarVencimento(
  e: { chargeId: string; novaData: string; escopo: EscopoVencimento },
  deps: DepsVencimento,
): Promise<ResultadoVencimento> {
  const { supabase, asaas, hoje } = deps;

  const { data: c, error } = await supabase
    .from("charges")
    .select("id, student_id, enrollment_id, status, due_date, product_id, description, notes, asaas_payment_id")
    .eq("id", e.chargeId)
    .maybeSingle();
  if (error || !c) throw new VencimentoError("Cobrança não encontrada.");
  if (!c.enrollment_id) throw new VencimentoError("Esta cobrança não pertence a uma matrícula.");

  const { data: matricula } = await supabase
    .from("enrollments")
    .select("id, due_day, status, pix_automatic_status, pix_automatic_authorization_id")
    .eq("id", c.enrollment_id)
    .maybeSingle();
  if (!matricula) throw new VencimentoError("Matrícula não encontrada.");
  if (["ativa", "aguardando"].includes(String(matricula.pix_automatic_status)) && matricula.pix_automatic_authorization_id) {
    throw new VencimentoError(
      "Esta matrícula usa Pix Automático: o débito está agendado no banco do aluno para a data original. Troque a forma de pagamento antes de mudar o vencimento.",
    );
  }

  // Todas as mensalidades da matrícula, para as travas de mês e de data repetida.
  const { data: lista, error: eLista } = await supabase
    .from("charges")
    .select("id, due_date, status, product_id, description, notes, asaas_payment_id")
    .eq("enrollment_id", c.enrollment_id)
    .is("product_id", null)
    .neq("status", "cancelado");
  if (eLista) throw eLista;
  const todas = (lista ?? []) as Linha[];

  const { data: grupos, error: eGrupo } = await supabase
    .from("pagamentos_agrupados_itens")
    .select("charge_id")
    .in("charge_id", todas.map((t) => t["id"]))
    .eq("ativo", true);
  if (eGrupo) throw eGrupo;
  const emGrupo = new Set(((grupos ?? []) as Linha[]).map((g) => String(g["charge_id"])));

  const paraPlano = (l: Linha) => ({
    id: String(l["id"]),
    due_date: String(l["due_date"]),
    status: String(l["status"]),
    product_id: (l["product_id"] as string | null) ?? null,
    description: (l["description"] as string | null) ?? null,
    notes: (l["notes"] as string | null) ?? null,
    em_grupo: emGrupo.has(String(l["id"])),
  });
  const irmas = todas.map(paraPlano);
  if (!irmas.some((i) => i.id === c.id)) irmas.push(paraPlano(c as Linha));

  const plano = planejarMudancaDeVencimento({
    cobranca: paraPlano(c as Linha),
    irmas,
    novaData: e.novaData,
    escopo: e.escopo,
    hoje,
    prefixoTaxa: PREFIXO_TAXA_MATRICULA,
  });

  const porId = new Map(todas.map((t) => [String(t["id"]), t]));
  porId.set(String(c.id), c as Linha);
  const falhas: string[] = [];
  let alteradas = 0;

  const mover = async (id: string, de: string, para: string) => {
    const atual = porId.get(id) as Linha;
    const asaasId = atual["asaas_payment_id"] as string | null;
    if (asaasId) await asaas.updatePayment(asaasId, { dueDate: para });
    const { error: eUp } = await supabase
      .from("charges")
      .update({ due_date: para, status: statusAposMudar(String(atual["status"]), para, hoje) })
      .eq("id", id)
      .in("status", ABERTAS);
    if (eUp) {
      // O banco recusou (ex.: outra mensalidade na mesma data): devolve a data no Asaas para os dois não divergirem.
      if (asaasId) await asaas.updatePayment(asaasId, { dueDate: de }).catch((err) => console.error("[vencimento] não consegui devolver a data no Asaas:", asaasId, err));
      throw (eUp as { code?: string }).code === "23505" ? new VencimentoError("Já existe outra mensalidade desta matrícula nessa data.") : eUp;
    }
    // Avisos ainda não enviados falavam da data antiga: saem da fila e a varredura gera de novo com a data nova.
    await supabase.from("notificacoes").delete().eq("charge_id", id).eq("status", "pendente");
    alteradas++;
  };

  // 1) A mensalidade escolhida. Se falhar aqui, nada mudou e o erro sobe.
  const [primeiro, ...futuras] = plano.alvos;
  await mover(primeiro!.id, primeiro!.de, primeiro!.para);

  // 2) Dia de vencimento da matrícula (para as mensalidades que o sistema ainda vai gerar).
  if (plano.novoDia !== null) {
    const { error: eDia } = await supabase.from("enrollments").update({ due_day: plano.novoDia }).eq("id", c.enrollment_id);
    if (eDia) falhas.push(`dia de vencimento da matrícula: ${String(eDia.message ?? eDia).slice(0, 120)}`);
  }

  // 3) Mensalidades futuras já criadas.
  for (const f of futuras) {
    try {
      await mover(f.id, f.de, f.para);
    } catch (err) {
      falhas.push(`${f.de}: ${err instanceof Error ? err.message.slice(0, 120) : "erro"}`);
    }
  }

  // Vencida que ganhou prazo: o aluno que só estava inadimplente por ela volta a ativo (nunca reativa inativo/trancado).
  if (c.status === "vencido" && c.student_id) {
    const { data: aluno } = await supabase.from("students").select("status").eq("id", c.student_id).maybeSingle();
    if (aluno?.status === "inadimplente" && (await deps.saude(String(c.student_id))).is_regular) {
      await supabase.from("students").update({ status: "ativo" }).eq("id", c.student_id);
    }
  }

  return { alteradas, novoDia: plano.novoDia, puladas: plano.puladas.map((p) => ({ due_date: p.due_date, motivo: p.motivo })), falhas };
}
