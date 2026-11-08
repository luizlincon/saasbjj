import type { SupabaseClient } from "@supabase/supabase-js";
import { REGRA_PADRAO, type RegraAtraso } from "@/lib/atraso";

/** Multa e juros configurados em Configurações. Sem configuração (ou erro de leitura), vale o padrão 2% e 1% ao mês. */
export async function carregarRegraAtraso(supabase: SupabaseClient): Promise<RegraAtraso> {
  const { data, error } = await supabase
    .from("academy_settings")
    .select("multa_percent, juros_mensal_percent")
    .maybeSingle();
  if (error || !data) return REGRA_PADRAO;
  const d = data as { multa_percent: number | string | null; juros_mensal_percent: number | string | null };
  return {
    multa: Number(d.multa_percent ?? REGRA_PADRAO.multa),
    jurosMensal: Number(d.juros_mensal_percent ?? REGRA_PADRAO.jurosMensal),
  };
}
