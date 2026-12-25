// Server-only. Recebimento pelo FlowFight (ver `src/lib/recebimento.ts`). O repasse usa o motor de `repasse.server.ts`.
import { supabaseAdmin, supabaseAdminBruto } from "@/integrations/supabase/client.server";
import { configDaAcademia, recebimentoLigado } from "@/lib/recebimento";
import { academiaDoContexto, comAcademia } from "@/lib/tenant.server";

export interface LinhaDeRecebimento {
  nome: string;
  cpf: string;
  pix_tipo: string;
  pix_chave: string;
  atualizado_em: string;
}

/** Dados da academia do contexto. Tabela ausente (migration não aplicada) ou erro = sem cadastro. */
export async function lerRecebimento(admin: any = supabaseAdmin): Promise<LinhaDeRecebimento | null> {
  if (!academiaDoContexto()) return null;
  const { data, error } = await admin.from("academia_recebimento").select("nome, cpf, pix_tipo, pix_chave, atualizado_em").maybeSingle();
  return error ? null : ((data as LinhaDeRecebimento | null) ?? null);
}

/** A academia do contexto recebe pela conta da plataforma? (ligado no servidor E dono com chave Pix cadastrada). */
export async function recebePelaPlataforma(): Promise<boolean> {
  return recebimentoLigado(process.env) && (await lerRecebimento()) !== null;
}

/**
 * Repassa o saldo de cada academia com chave Pix cadastrada, cada uma no seu contexto. Inclui academia suspensa: o dinheiro
 * é dela. Quem tem chave própria do Asaas fica de fora (recebe direto). Erro de uma não impede as outras.
 */
export async function repassarAcademias(
  executar: (config: ReturnType<typeof configDaAcademia>) => Promise<unknown>,
  listar: () => Promise<string[]> = async () => {
    const { data, error } = await (supabaseAdminBruto as any).from("academia_recebimento").select("academia_id");
    if (error) throw error;
    return ((data ?? []) as { academia_id: string }[]).map((l) => l.academia_id);
  },
): Promise<number> {
  if (!recebimentoLigado(process.env)) return 0;
  const { ACADEMIA_PADRAO_ID } = await import("@/lib/academia");
  let feitas = 0;
  for (const id of await listar()) {
    if (id === ACADEMIA_PADRAO_ID) continue; // a academia do dono da plataforma usa o repasse por ambiente
    try {
      await comAcademia(id, async () => {
        const { data: propria } = await (supabaseAdmin as any).from("academia_integracoes").select("segredos_cifrados").eq("provedor", "asaas").maybeSingle();
        if ((propria as { segredos_cifrados?: string | null } | null)?.segredos_cifrados) return;
        const config = configDaAcademia(process.env, await lerRecebimento());
        if (!config.ligado) return;
        await executar(config);
        feitas++;
      });
    } catch (e) {
      console.error("[repasse] erro na academia", id, e);
    }
  }
  return feitas;
}
