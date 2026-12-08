import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

/** SÓ o super admin (`admin_master`), checado com o cliente de serviço em toda chamada: mexe no dinheiro cobrado e no Asaas. */
async function exigirSuperAdmin(userId: string | undefined) {
  if (!userId) throw new Error("Sem permissão.");
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const admin = supabaseAdmin as any;
  const { data } = await admin.from("user_roles").select("role").eq("user_id", userId).eq("role", "admin_master").limit(1).maybeSingle();
  if (!data) throw new Error("Só o super admin pode alterar o valor da mensalidade.");
  return admin;
}

export const alterarValorMensalidadeFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z
      .object({
        enrollmentId: z.string().uuid(),
        chargeId: z.string().uuid().nullish(),
        novoValor: z.number().finite(),
        escopo: z.enum(["so_esta", "esta_e_futuras"]),
        motivo: z.string().max(200),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    const usuarioId = (context as { userId?: string }).userId;
    const admin = await exigirSuperAdmin(usuarioId);
    const { AsaasClient } = await import("@/lib/payments/asaas.server");
    const { brtParts } = await import("@/lib/brt");
    const { alterarValorDaMensalidade } = await import("./valor-mensalidade.server");
    const { ValorMensalidadeError } = await import("@/lib/valor-mensalidade");
    try {
      return await alterarValorDaMensalidade(
        { ...data, usuarioId: usuarioId! },
        { supabase: admin, asaas: AsaasClient as never, hoje: brtParts(new Date()).todayISO },
      );
    } catch (e) {
      if (e instanceof ValorMensalidadeError) throw new Error(e.message);
      console.error("[valor-mensalidade]", e);
      throw new Error("Não foi possível concluir agora. Confira a mensalidade na ficha antes de repetir.");
    }
  });
