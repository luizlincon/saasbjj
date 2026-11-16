import type { SupabaseClient } from "@supabase/supabase-js";
import { brtParts } from "@/lib/brt";

/**
 * Conciliação das mensalidades com o Asaas. O webhook é o caminho normal, mas se o Asaas não entregar um aviso (queda do
 * portal, fila pausada por falhas), o aluno que pagou continuaria cobrado e o que atrasou continuaria "em dia".
 * Uma vez por hora, confere no Asaas as cobranças em aberto que já venceram (ou vencem hoje), nos últimos dias:
 *  - paga no Asaas e aberta aqui      -> dá a baixa pelo mesmo caminho do webhook;
 *  - vencida no Asaas e pendente aqui -> marca vencida (mesma regra do webhook).
 * Falha de uma cobrança não para as outras. Nunca cancela nada: só corrige o que o Asaas já decidiu.
 */
export interface AsaasConciliacao {
  buscarPagamento(id: string): Promise<{ status?: string | null; deleted?: boolean | null }>;
}

export interface ResumoConciliacao {
  verificadas: number;
  baixadas: number;
  vencidas: number;
  falhas: string[];
}

const DIAS_PARA_TRAS = 15;
const LIMITE_POR_CICLO = 100;
const PAGO = new Set(["RECEIVED", "CONFIRMED", "RECEIVED_IN_CASH"]);

function diaAnterior(iso: string, dias: number): string {
  const [a, m, d] = iso.split("-").map(Number) as [number, number, number];
  return new Date(Date.UTC(a, m - 1, d - dias)).toISOString().slice(0, 10);
}

/** Só roda no primeiro quarto de hora de cada hora de Brasília (o timer chama a cada 15 min). */
export function ehHoraDeConciliar(agora: Date): boolean {
  return brtParts(agora).minutes % 60 < 15;
}

export async function conciliarCobrancas(deps: {
  supabase: SupabaseClient;
  asaas: AsaasConciliacao;
  /** Dá a baixa da cobrança (mesma função do webhook). */
  ativar: (chargeId: string) => Promise<void>;
  /** Marca a cobrança vencida (mesma função do webhook). */
  registrarAtraso: (charge: { id: string; student_id: string | null }) => Promise<void>;
  agora?: Date | undefined;
}): Promise<ResumoConciliacao> {
  const hoje = brtParts(deps.agora ?? new Date()).todayISO;
  const resumo: ResumoConciliacao = { verificadas: 0, baixadas: 0, vencidas: 0, falhas: [] };

  const { data, error } = await deps.supabase
    .from("charges")
    .select("id, student_id, status, asaas_payment_id, due_date")
    .in("status", ["pendente", "vencido"])
    .not("asaas_payment_id", "is", null)
    .gte("due_date", diaAnterior(hoje, DIAS_PARA_TRAS))
    .lte("due_date", hoje)
    .order("due_date", { ascending: true })
    .limit(LIMITE_POR_CICLO);
  if (error) throw error;

  for (const c of (data ?? []) as Array<{ id: string; student_id: string | null; status: string; asaas_payment_id: string }>) {
    resumo.verificadas++;
    try {
      const p = await deps.asaas.buscarPagamento(c.asaas_payment_id);
      if (p.deleted) continue; // apagada no Asaas: quem cancela é o webhook/ação manual, nunca esta rotina
      const situacao = String(p.status ?? "");
      if (PAGO.has(situacao)) {
        await deps.ativar(c.id);
        resumo.baixadas++;
      } else if (situacao === "OVERDUE" && c.status === "pendente") {
        await deps.registrarAtraso({ id: c.id, student_id: c.student_id });
        resumo.vencidas++;
      }
    } catch (e) {
      console.error("[conciliacao] falha na cobrança", c.id, e instanceof Error ? e.message.slice(0, 150) : e);
      resumo.falhas.push(c.id);
    }
  }
  return resumo;
}
