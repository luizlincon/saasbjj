import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { MAX_LINHAS_MASSA, validarLinha } from "@/lib/matricula-massa";

const schema = z.object({
  planId: z.string().min(1),
  cycle: z.enum(["mensal", "semestral", "anual"]),
  classIds: z.array(z.string()).max(20),
  paymentMethod: z.enum(["pix", "dinheiro", "debito", "transferencia"]),
  // O servidor relê e revalida cada linha: o navegador só manda o texto dos campos.
  linhas: z.array(z.object({ linha: z.number().int(), campos: z.array(z.string().max(200)).max(10) })).min(1).max(MAX_LINHAS_MASSA),
});

/** Cadastro em massa interno. Só administração. Devolve o resultado de CADA linha (uma falha não derruba as outras). */
export const matricularEmMassaFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => schema.parse(d))
  .handler(async ({ data, context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const admin: any = supabaseAdmin;
    const userId = (context as { userId?: string }).userId;
    if (!userId) throw new Error("Não autenticado.");
    const { data: papel } = await admin.from("user_roles").select("role").eq("user_id", userId).in("role", ["admin", "admin_master"]).limit(1).maybeSingle();
    if (!papel) throw new Error("Não autorizado: acesso restrito a administradores.");

    const { brtParts } = await import("@/lib/brt");
    const hojeISO = brtParts(new Date()).todayISO;
    const validas = [];
    const invalidas: Array<{ linha: number; nome: string; ok: false; erro: string }> = [];
    for (const l of data.linhas) {
      const r = validarLinha(l.campos, l.linha, hojeISO);
      if (typeof r === "string") invalidas.push({ linha: l.linha, nome: l.campos[0] ?? "", ok: false, erro: r });
      else validas.push(r);
    }
    const { matricularEmMassa } = await import("./matricula-massa.server");
    const { AsaasClient } = await import("@/lib/payments/asaas.server");
    const feitas = await matricularEmMassa(
      admin,
      validas,
      { planId: data.planId, cycle: data.cycle, classIds: data.classIds, paymentMethod: data.paymentMethod, hojeISO, criadoPor: userId },
      data.paymentMethod === "pix" ? (AsaasClient as never) : null,
    );
    return { resultados: [...feitas, ...invalidas].sort((a, b) => a.linha - b.linha) };
  });

/** Só administração: gera o acesso (e-mail + link seguro para criar a senha) de quem foi cadastrado em massa e ainda não tem conta. */
export const gerarAcessosDoLoteFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const admin: any = supabaseAdmin;
    const userId = (context as { userId?: string }).userId;
    if (!userId) throw new Error("Não autenticado.");
    const { data: papel } = await admin.from("user_roles").select("role").eq("user_id", userId).in("role", ["admin", "admin_master"]).limit(1).maybeSingle();
    if (!papel) throw new Error("Não autorizado: acesso restrito a administradores.");
    const { gerarAcessosDoLote } = await import("./matricula-massa.server");
    return await gerarAcessosDoLote(admin);
  });
