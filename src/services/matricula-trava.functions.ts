import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

/** Só administração (admin e admin master). Devolve o id do usuário. */
async function exigirAdmin(context: unknown, admin: any): Promise<string> {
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
  return userId;
}

/** Administração e professores (cancelamento de matrícula a pedido do aluno). Devolve o id do usuário. */
async function exigirEquipe(context: unknown, admin: any): Promise<string> {
  const userId = (context as { userId?: string }).userId;
  if (!userId) throw new Error("Não autenticado.");
  const { data: papel } = await admin
    .from("user_roles")
    .select("role")
    .eq("user_id", userId)
    .in("role", ["admin", "admin_master", "teacher"])
    .limit(1)
    .maybeSingle();
  if (!papel) throw new Error("Acesso negado: somente administração e professores.");
  return userId;
}

const travarSchema = z.object({
  enrollmentId: z.string().uuid(),
  motivo: z.string().max(300).nullish(),
  vencidas: z.enum(["liquidar", "manter"]),
});

export const travarMatriculaFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => travarSchema.parse(d))
  .handler(async ({ data, context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { AsaasClient } = await import("@/lib/payments/asaas.server");
    const { brtParts } = await import("@/lib/brt");
    const { travarMatricula } = await import("@/services/matricula-trava.server");
    const admin: any = supabaseAdmin;
    const usuarioId = await exigirAdmin(context, admin);
    return travarMatricula(
      { enrollmentId: data.enrollmentId, motivo: data.motivo ?? null, vencidas: data.vencidas, usuarioId },
      { supabase: admin, asaas: AsaasClient, hoje: brtParts(new Date()).todayISO },
    );
  });

const idSchema = z.object({ enrollmentId: z.string().uuid() });

export const destravarMatriculaFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => idSchema.parse(d))
  .handler(async ({ data, context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { AsaasClient } = await import("@/lib/payments/asaas.server");
    const { brtParts } = await import("@/lib/brt");
    const { destravarMatricula } = await import("@/services/matricula-trava.server");
    const { getStudentFinancialHealth } = await import("@/services/financial-motor.server");
    const admin: any = supabaseAdmin;
    const usuarioId = await exigirAdmin(context, admin);
    const { asaasConfigurado } = await import("@/services/integracoes.server");
    const cobrar = await asaasConfigurado();
    return destravarMatricula(
      { enrollmentId: data.enrollmentId, usuarioId },
      {
        cobrar,
        supabase: admin,
        asaas: AsaasClient as never,
        hoje: brtParts(new Date()).todayISO,
        saude: getStudentFinancialHealth,
      },
    );
  });

/** Gera agora a próxima parcela da matrícula (antecipar), sem esperar a janela de antecedência. */
export const anteciparMensalidadeFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => idSchema.parse(d))
  .handler(async ({ data, context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { AsaasClient } = await import("@/lib/payments/asaas.server");
    const { gerarMensalidades } = await import("@/services/mensalidades/gerar.server");
    const admin: any = supabaseAdmin;
    await exigirAdmin(context, admin);
    const r = await gerarMensalidades({
      supabase: admin,
      asaas: AsaasClient as never,
      matriculaId: data.enrollmentId,
      antecipar: true,
    });
    // A falha vem como "<id da matrícula>: motivo"; na tela só interessa o motivo.
    if (r.falhas.length) throw new Error(r.falhas[0]!.replace(/^[0-9a-f-]{36}: /i, ""));
    if (r.atrasadas.length) throw new Error("O próximo vencimento já passou: dê baixa ou gere a cobrança à mão.");
    return { geradas: r.geradas };
  });

const cancelarSchema = z.object({
  chargeId: z.string().uuid(),
  ateAsSeguintes: z.boolean(),
  motivo: z.string().max(200).nullish(),
});

/** Cancela mensalidade(s) em aberto: sai do Asaas e deixa de contar no caixa. Só administração. */
export const cancelarCobrancasFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => cancelarSchema.parse(d))
  .handler(async ({ data, context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { AsaasClient } = await import("@/lib/payments/asaas.server");
    const { brtParts } = await import("@/lib/brt");
    const { cancelarCobrancas } = await import("@/services/cobranca-cancelar.server");
    const { getStudentFinancialHealth } = await import("@/services/financial-motor.server");
    const admin: any = supabaseAdmin;
    const usuarioId = await exigirAdmin(context, admin);
    return cancelarCobrancas(
      { chargeId: data.chargeId, ateAsSeguintes: data.ateAsSeguintes, motivo: data.motivo ?? null, usuarioId },
      { supabase: admin, asaas: AsaasClient, saude: getStudentFinancialHealth, hoje: brtParts(new Date()).todayISO },
    );
  });

const vencimentoSchema = z.object({
  chargeId: z.string().uuid(),
  novaData: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  escopo: z.enum(["so_esta", "esta_e_futuras"]),
});

/** Muda o vencimento de uma mensalidade em aberto (só esta, ou esta e as futuras). Só administração. */
export const alterarVencimentoFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => vencimentoSchema.parse(d))
  .handler(async ({ data, context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { AsaasClient } = await import("@/lib/payments/asaas.server");
    const { brtParts } = await import("@/lib/brt");
    const { alterarVencimento } = await import("@/services/vencimento.server");
    const { getStudentFinancialHealth } = await import("@/services/financial-motor.server");
    const admin: any = supabaseAdmin;
    const usuarioId = await exigirAdmin(context, admin);
    return alterarVencimento({ ...data, usuarioId }, {
      supabase: admin,
      asaas: AsaasClient,
      saude: getStudentFinancialHealth,
      hoje: brtParts(new Date()).todayISO,
    });
  });

const cancelarMatriculaSchema = z.object({
  enrollmentId: z.string().uuid(),
  motivo: z.string().max(300).nullish(),
  vencidas: z.enum(["liquidar", "manter"]),
});

/** Cancela a matrícula (aluno pediu para sair): para de cobrar no Asaas e fora do caixa. Administração e professores. */
export const cancelarMatriculaFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => cancelarMatriculaSchema.parse(d))
  .handler(async ({ data, context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { AsaasClient } = await import("@/lib/payments/asaas.server");
    const { brtParts } = await import("@/lib/brt");
    const { cancelarMatricula } = await import("@/services/matricula-cancelar.server");
    const { getStudentFinancialHealth } = await import("@/services/financial-motor.server");
    const admin: any = supabaseAdmin;
    const usuarioId = await exigirEquipe(context, admin);
    // Perdoar (cancelar) as parcelas vencidas é decisão financeira: só a administração.
    if (data.vencidas === "liquidar") {
      const { ehAdministracao } = await import("@/services/permissoes.server");
      if (!(await ehAdministracao(admin, usuarioId))) {
        throw new Error("Só a administração pode cancelar as parcelas vencidas. Cancele mantendo as vencidas em aberto.");
      }
    }
    return cancelarMatricula(
      { enrollmentId: data.enrollmentId, motivo: data.motivo ?? null, vencidas: data.vencidas, usuarioId },
      { supabase: admin, asaas: AsaasClient, saude: getStudentFinancialHealth, hoje: brtParts(new Date()).todayISO },
    );
  });

/** Reativa uma matrícula cancelada com um clique (volta a cobrar do próximo vencimento). Só administração. */
export const reativarMatriculaFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => idSchema.parse(d))
  .handler(async ({ data, context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { AsaasClient } = await import("@/lib/payments/asaas.server");
    const { brtParts } = await import("@/lib/brt");
    const { reativarMatricula } = await import("@/services/matricula-reativar.server");
    const { getStudentFinancialHealth } = await import("@/services/financial-motor.server");
    const admin: any = supabaseAdmin;
    const usuarioId = await exigirAdmin(context, admin);
    const { gerarMensalidades } = await import("@/services/mensalidades/gerar.server");
    const { asaasConfigurado } = await import("@/services/integracoes.server");
    const cobrar = await asaasConfigurado();
    return reativarMatricula(
      { enrollmentId: data.enrollmentId, usuarioId },
      {
        cobrar,
        supabase: admin,
        asaas: AsaasClient as never,
        hoje: brtParts(new Date()).todayISO,
        saude: getStudentFinancialHealth,
        gerarParcelas: cobrar ? (matriculaId) => gerarMensalidades({ supabase: admin, asaas: AsaasClient as never, matriculaId }) : undefined,
      },
    );
  });

/** Resumo do que o cancelamento vai atingir (administração e professores; só a administração recebe valores). */
export const resumoCancelamentoFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ enrollmentId: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { brtParts } = await import("@/lib/brt");
    const { resumoParaCancelar } = await import("@/services/matricula-cancelar.server");
    const admin: any = supabaseAdmin;
    const userId = await exigirEquipe(context, admin);
    const { data: papelAdmin } = await admin
      .from("user_roles")
      .select("role")
      .eq("user_id", userId)
      .in("role", ["admin", "admin_master"])
      .limit(1)
      .maybeSingle();
    return resumoParaCancelar(admin, { enrollmentId: data.enrollmentId, hoje: brtParts(new Date()).todayISO, mostrarValores: !!papelAdmin });
  });

/** Histórico de cancelamentos do aluno (administração e professores). */
export const historicoCancelamentosFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ studentId: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { historicoDeCancelamentos } = await import("@/services/matricula-cancelar.server");
    const admin: any = supabaseAdmin;
    await exigirEquipe(context, admin);
    return historicoDeCancelamentos(admin, data.studentId);
  });
