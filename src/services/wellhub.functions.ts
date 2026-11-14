import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

/** Só administração (admin e admin master). */
async function exigirAdmin(context: unknown, admin: any): Promise<void> {
  const userId = (context as { userId?: string }).userId;
  if (!userId) throw new Error("Não autenticado.");
  const { data: papel } = await admin.from("user_roles").select("role").eq("user_id", userId).in("role", ["admin", "admin_master"]).limit(1).maybeSingle();
  if (!papel) throw new Error("Acesso negado: somente a administração.");
}

/** Situação da conexão: o que já está configurado e quantos eventos chegaram. Nunca devolve segredo. */
export const wellhubResumoFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const admin: any = supabaseAdmin;
    await exigirAdmin(context, admin);
    const { count: recebidos } = await admin.from("wellhub_agendamentos").select("id", { count: "exact", head: true });
    const { data: ultimo } = await admin.from("wellhub_agendamentos").select("recebido_em").order("recebido_em", { ascending: false }).limit(1).maybeSingle();
    const { count: turmasLigadas } = await admin.from("wellhub_turmas").select("id", { count: "exact", head: true }).eq("ativo", true);
    return {
      segredoConfigurado: !!process.env["WELLHUB_WEBHOOK_SECRET"],
      chaveApiConfigurada: !!process.env["WELLHUB_API_TOKEN"],
      idAcademia: process.env["WELLHUB_GYM_ID"] ?? null,
      urlDoAviso: `${(process.env["PUBLIC_SITE_URL"] ?? "https://www.progressivebjj.com.br").replace(/\/$/, "")}/api/public/wellhub-webhook`,
      recebidos: recebidos ?? 0,
      ultimoEm: (ultimo as { recebido_em?: string } | null)?.recebido_em ?? null,
      turmasLigadas: turmasLigadas ?? 0,
    };
  });

/** Agendamentos e demais eventos recebidos, do mais recente para o mais antigo. */
export const wellhubAgendamentosFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const admin: any = supabaseAdmin;
    await exigirAdmin(context, admin);
    const { data, error } = await admin
      .from("wellhub_agendamentos")
      .select("id, tipo, booking_number, usuario_nome, wellhub_class_id, class_id, inicio, status, avisado_em, recebido_em, classes(name)")
      .order("recebido_em", { ascending: false })
      .limit(100);
    if (error) throw new Error("Não consegui carregar os agendamentos.");
    return (data ?? []) as Array<{
      id: string;
      tipo: string;
      booking_number: string | null;
      usuario_nome: string | null;
      wellhub_class_id: string | null;
      class_id: string | null;
      inicio: string | null;
      status: string;
      avisado_em: string | null;
      recebido_em: string;
      classes: { name: string } | null;
    }>;
  });

/** Turmas do sistema e a ligação de cada uma com a aula do Wellhub. */
export const wellhubTurmasFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const admin: any = supabaseAdmin;
    await exigirAdmin(context, admin);
    const { data: turmas, error } = await admin.from("classes").select("id, name, start_time, weekdays, active").eq("active", true).order("name");
    if (error) throw new Error("Não consegui carregar as turmas.");
    const { data: ligas } = await admin.from("wellhub_turmas").select("class_id, wellhub_class_id, vagas, ativo");
    const porTurma = new Map(((ligas ?? []) as Array<{ class_id: string; wellhub_class_id: string | null; vagas: number; ativo: boolean }>).map((l) => [l.class_id, l]));
    return ((turmas ?? []) as Array<{ id: string; name: string; start_time: string; weekdays: number[] }>).map((t) => ({
      ...t,
      ligacao: porTurma.get(t.id) ?? null,
    }));
  });

const salvarSchema = z.object({
  classId: z.string().uuid(),
  ativo: z.boolean(),
  wellhubClassId: z.string().trim().max(80).nullish(),
  vagas: z.number().int().min(0).max(200),
});

/** Liga (ou desliga) uma turma do sistema à aula do Wellhub. */
export const wellhubSalvarTurmaFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => salvarSchema.parse(d))
  .handler(async ({ data, context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const admin: any = supabaseAdmin;
    await exigirAdmin(context, admin);
    const { error } = await admin.from("wellhub_turmas").upsert(
      { class_id: data.classId, ativo: data.ativo, wellhub_class_id: data.wellhubClassId?.trim() || null, vagas: data.vagas },
      { onConflict: "class_id" },
    );
    if (error) {
      if ((error as { code?: string }).code === "23505") throw new Error("Esse código de aula do Wellhub já está ligado a outra turma.");
      throw new Error("Não consegui salvar a ligação da turma.");
    }
    return { ok: true };
  });
