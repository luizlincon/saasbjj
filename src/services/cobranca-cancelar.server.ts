import type { SupabaseClient } from "@supabase/supabase-js";

/**
 * Cancelar mensalidade (administração): a cobrança em aberto sai do Asaas (o cliente não consegue mais pagar) e vira `cancelado`
 * no sistema, que não entra em recebido, a vencer, vencido nem no caixa (`IGNORADAS` em `lib/painel.ts`).
 *
 * Só cobrança EM ABERTO (`pendente`/`vencido`): paga nunca se cancela aqui (seria estorno). Cobrança dentro de um PIX único aberto
 * é recusada (cancele o PIX único antes). O gerador de mensalidades NÃO recria a cobrança cancelada, mas continua gerando as
 * próximas: para parar de vez, a matrícula precisa ser travada.
 */

export interface DepsCancelar {
  supabase: SupabaseClient;
  asaas: { deletePayment: (id: string) => Promise<unknown> };
  /** Reavalia a situação financeira do aluno depois do cancelamento. */
  saude: (studentId: string) => Promise<{ is_regular: boolean }>;
  /** Hoje em Brasília, `YYYY-MM-DD`. */
  hoje: string;
}

type Linha = Record<string, any>;

const ABERTAS = ["pendente", "vencido"];

/** Cobrança que o Asaas já não conhece (apagada antes) não impede o cancelamento aqui. */
const jaNaoExiste = (e: unknown) => /Asaas API error: 404/.test(String((e as Error)?.message));

export async function cancelarCobrancas(
  e: { chargeId: string; ateAsSeguintes: boolean; motivo?: string | null; usuarioId: string },
  deps: DepsCancelar,
): Promise<{ canceladas: number; valor: number; falhas: string[] }> {
  const { supabase, asaas, hoje } = deps;
  const { data: c, error } = await supabase
    .from("charges")
    .select("id, student_id, enrollment_id, status, due_date, product_id")
    .eq("id", e.chargeId)
    .maybeSingle();
  if (error || !c) throw new Error("Cobrança não encontrada.");
  if (!ABERTAS.includes(c.status)) throw new Error("Só dá para cancelar cobrança em aberto. Para devolver um pagamento, faça o estorno.");

  let alvos: Linha[] = [c as Linha];
  if (e.ateAsSeguintes && c.enrollment_id && !c.product_id) {
    const { data: seguintes, error: eSeg } = await supabase
      .from("charges")
      .select("id, student_id, enrollment_id, status, due_date, amount, asaas_payment_id, notes")
      .eq("enrollment_id", c.enrollment_id)
      .is("product_id", null)
      .in("status", ABERTAS)
      .gte("due_date", c.due_date)
      .order("due_date", { ascending: true });
    if (eSeg) throw eSeg;
    alvos = (seguintes ?? []) as Linha[];
  } else {
    const { data: completa, error: eCom } = await supabase
      .from("charges")
      .select("id, student_id, enrollment_id, status, due_date, amount, asaas_payment_id, notes")
      .eq("id", e.chargeId)
      .maybeSingle();
    if (eCom || !completa) throw new Error("Cobrança não encontrada.");
    alvos = [completa as Linha];
  }

  const { data: emGrupo, error: eGrupo } = await supabase
    .from("pagamentos_agrupados_itens")
    .select("charge_id")
    .in("charge_id", alvos.map((a) => a["id"]))
    .eq("ativo", true);
  if (eGrupo) throw eGrupo;
  if (emGrupo && emGrupo.length > 0) throw new Error("Há cobrança dentro de um PIX único aberto. Cancele o PIX único antes de cancelar a mensalidade.");

  const rotulo = `Cancelada pela administração em ${hoje}${e.motivo?.trim() ? `: ${e.motivo.trim().slice(0, 200)}` : ""}`;
  let canceladas = 0;
  let valor = 0;
  const falhas: string[] = [];
  for (const a of alvos) {
    try {
      // Primeiro o Asaas: se ele falhar, a cobrança continua cobrável E contada, sem divergência entre os dois.
      if (a["asaas_payment_id"]) {
        try {
          await asaas.deletePayment(String(a["asaas_payment_id"]));
        } catch (err) {
          if (!jaNaoExiste(err)) throw err;
        }
      }
      const notas = [a["notes"], rotulo].filter(Boolean).join(" | ");
      const { error: eUp } = await supabase
        .from("charges")
        .update({ status: "cancelado", notes: notas })
        .eq("id", a["id"])
        .in("status", ABERTAS);
      if (eUp) throw eUp;
      canceladas++;
      valor += Number(a["amount"] ?? 0);
    } catch (err) {
      falhas.push(`${a["due_date"]}: ${err instanceof Error ? err.message.slice(0, 120) : "erro"}`);
      break; // não segue adiante com o Asaas em falha: o que já foi cancelado fica e o resto continua intacto
    }
  }

  // Aluno que só estava inadimplente por esta cobrança volta a ativo (nunca reativa quem está inativo/trancado).
  if (canceladas > 0) {
    const { data: aluno } = await supabase.from("students").select("status").eq("id", c.student_id).maybeSingle();
    if (aluno?.status === "inadimplente" && (await deps.saude(c.student_id)).is_regular) {
      await supabase.from("students").update({ status: "ativo" }).eq("id", c.student_id);
    }
  }
  return { canceladas, valor, falhas };
}
