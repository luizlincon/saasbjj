import type { SupabaseClient } from "@supabase/supabase-js";
import { PREFIXO_TAXA_MATRICULA } from "@/lib/billing";
import { planejarMudancaDeVencimento, statusAposMudar, VencimentoError, type EscopoVencimento } from "@/lib/vencimento";

/**
 * Mudança de vencimento (administração): a data muda no Asaas (o PIX/fatura que o cliente já tem continua valendo, só com a data
 * nova) e no sistema. Duas opções: só esta mensalidade, ou esta e as futuras (muda o dia de vencimento da matrícula e as mensalidades
 * já criadas). As regras estão em `lib/vencimento.ts`; aqui só a ordem das gravações e o que pode falhar no meio.
 *
 * Ordem segura: a mensalidade escolhida primeiro (se falhar, NADA mudou); depois o dia da matrícula; depois as futuras, uma a uma
 * (falha de uma não desfaz as outras: volta no resultado). Cada cobrança vai primeiro ao banco (condicionada a continuar em aberto)
 * e só então ao Asaas; se o Asaas recusar (e a data não tiver sido aplicada lá), o banco volta ao que era.
 *
 * Pix Automático (ativo ou aguardando): recusado. O débito é agendado no banco do aluno para a data original.
 */

export interface DepsVencimento {
  supabase: SupabaseClient;
  asaas: {
    updatePayment: (id: string, d: { dueDate: string }) => Promise<unknown>;
    /** Opcional: confere a data real no Asaas quando a mudança dá erro (pode ter sido aplicada mesmo assim: tempo esgotado). */
    buscarPagamento?: (id: string) => Promise<{ dueDate?: string | null }>;
  };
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
  e: { chargeId: string; novaData: string; escopo: EscopoVencimento; /** Quem alterou (vai para o registro da cobrança). */ usuarioId?: string },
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
    .select("id, due_day, status, end_date, pix_automatic_status, pix_automatic_authorization_id")
    .eq("id", c.enrollment_id)
    .maybeSingle();
  if (!matricula) throw new VencimentoError("Matrícula não encontrada.");
  // Matrícula ainda sem o 1º pagamento (`pendente`): a cobrança é a da entrada (taxa, cupom, captura de lead); não se mexe nela por aqui.
  if (matricula.status !== "ativa") throw new VencimentoError("Só dá para mudar o vencimento de matrícula ativa.");
  if (["ativa", "aguardando"].includes(String(matricula.pix_automatic_status)) || matricula.pix_automatic_authorization_id) {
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
    fimContrato: (matricula.end_date as string | null) ?? null,
  });

  const porId = new Map(todas.map((t) => [String(t["id"]), t]));
  porId.set(String(c.id), c as Linha);
  const falhas: string[] = [];
  let alteradas = 0;

  /**
   * Avisos de cobrança (véspera, vencimento, atraso) falavam da data antiga. A chave única da fila NÃO leva a data, então apagar só os
   * pendentes não basta: os já enviados bloqueariam os avisos da data nova. Os que ainda não saíram são apagados; os demais ganham um
   * sufixo na chave (ficam no histórico) e a varredura de 15 min gera tudo de novo para a data nova.
   */
  const TIPOS_DE_COBRANCA = ["lembrete_vespera", "vencimento", "atraso", "aviso_professor_atraso"];
  const renovarAvisos = async (id: string, de: string) => {
    try {
      await supabase.from("notificacoes").delete().eq("charge_id", id).in("tipo", TIPOS_DE_COBRANCA).in("status", ["pendente", "sem_destino", "falhou"]);
      const { data: antigos } = await supabase.from("notificacoes").select("id, chave").eq("charge_id", id).in("tipo", TIPOS_DE_COBRANCA);
      for (const a of (antigos ?? []) as Linha[]) {
        await supabase.from("notificacoes").update({ chave: `${a["chave"]}#antes-${de}-${Date.now()}` }).eq("id", a["id"]);
      }
    } catch (err) {
      console.error("[vencimento] avisos não renovados:", id, err);
      falhas.push(`${de}: a data mudou, mas os avisos de cobrança não foram renovados`);
    }
  };

  /**
   * Banco PRIMEIRO, Asaas depois: se o Asaas recusar, o banco volta (sempre possível). No sentido contrário, uma cobrança vencida
   * (data passada) não poderia ser devolvida no Asaas, que não aceita data anterior a hoje.
   */
  const mover = async (id: string, de: string, para: string) => {
    const atual = porId.get(id) as Linha;
    const asaasId = atual["asaas_payment_id"] as string | null;
    const statusAntes = String(atual["status"]);
    // Registro de quem mudou e quando (como no cancelamento). Vai ao FIM das observações: marcas lidas por prefixo (ex.: QR do Pix
    // Automático) continuam valendo.
    const notasAntes = (atual["notes"] as string | null) ?? null;
    const dataBR = (iso: string) => iso.split("-").reverse().join("/");
    const registro = `Vencimento alterado de ${dataBR(de)} para ${dataBR(para)} em ${dataBR(hoje)}${e.usuarioId ? ` (admin ${e.usuarioId.slice(0, 8)})` : ""}`;
    const notas = [notasAntes, registro].filter(Boolean).join(" | ").slice(0, 1000);
    const { data: gravadas, error: eUp } = await supabase
      .from("charges")
      .update({ due_date: para, status: statusAposMudar(statusAntes, para, hoje), notes: notas })
      .eq("id", id)
      .in("status", ABERTAS)
      .select("id");
    if (eUp) throw (eUp as { code?: string }).code === "23505" ? new VencimentoError("Já existe outra mensalidade desta matrícula nessa data.") : eUp;
    // Zero linhas: a cobrança foi paga ou cancelada enquanto isto rodava. Nada mudou (e o Asaas nem foi chamado).
    if (!gravadas || gravadas.length === 0) {
      throw new VencimentoError("A cobrança mudou de situação (paga ou cancelada) enquanto o vencimento era alterado. Nada foi alterado.");
    }

    if (asaasId) {
      try {
        await asaas.updatePayment(asaasId, { dueDate: para });
      } catch (err) {
        // Tempo esgotado ou resposta perdida: o Asaas pode ter aplicado a data. Confere antes de desfazer.
        const aplicada = await Promise.resolve(asaas.buscarPagamento?.(asaasId))
          .then((p) => p?.dueDate === para)
          .catch(() => false);
        if (!aplicada) {
          const { error: eVolta } = await supabase.from("charges").update({ due_date: de, status: statusAntes, notes: notasAntes }).eq("id", id);
          if (eVolta) {
            console.error("[vencimento] DIVERGÊNCIA: banco com a data nova e Asaas com a antiga:", id, eVolta);
            throw new VencimentoError(`Atenção: o Asaas recusou a data e o sistema não conseguiu voltar atrás (cobrança ${id}). Confira esta mensalidade.`);
          }
          throw err;
        }
      }
    }
    await renovarAvisos(id, de);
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
