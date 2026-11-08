import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

/**
 * Aplica a multa e os juros salvos em Configurações às cobranças que JÁ estão em aberto no Asaas (as novas já nascem
 * com a regra). Falha numa cobrança não para as outras: o resultado diz quantas foram e quantas não.
 */
export const aplicarRegraAtrasoAbertasFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { AsaasClient } = await import("@/lib/payments/asaas.server");
    const { carregarRegraAtraso } = await import("@/services/regra-atraso.server");
    const admin: any = supabaseAdmin;
    const userId = (context as { userId?: string }).userId;
    if (!userId) throw new Error("Não autenticado.");
    const { data: papel } = await admin
      .from("user_roles")
      .select("role")
      .eq("user_id", userId)
      .in("role", ["admin", "admin_master"])
      .limit(1)
      .maybeSingle();
    if (!papel) throw new Error("Acesso negado: somente a administração.");

    const regra = await carregarRegraAtraso(admin);
    // Zerado também precisa ir: o Asaas só remove a multa/juros se receber 0.
    const campos = { fine: { value: regra.multa }, interest: { value: regra.jurosMensal } };

    const { data: abertas, error } = await admin
      .from("charges")
      .select("id, asaas_payment_id")
      .in("status", ["pendente", "vencido"])
      .not("asaas_payment_id", "is", null)
      .limit(500);
    if (error) throw error;

    let atualizadas = 0;
    let falhas = 0;
    for (const c of (abertas ?? []) as { id: string; asaas_payment_id: string }[]) {
      try {
        await AsaasClient.updatePayment(c.asaas_payment_id, campos);
        atualizadas++;
      } catch (e) {
        falhas++;
        console.error("[regra-atraso] falha ao atualizar", c.id, e);
      }
    }
    return { atualizadas, falhas, regra };
  });
