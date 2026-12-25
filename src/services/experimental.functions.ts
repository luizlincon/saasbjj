import { createServerFn } from "@tanstack/react-start";
import { getRequest } from "@tanstack/react-start/server";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { LimitadorDeTentativas } from "@/lib/segunda-via";

// Página pública que grava dados e manda WhatsApp: limites por IP e por telefone, para ninguém usar de arma contra terceiros.
const leituraPorIp = new LimitadorDeTentativas(60, 10 * 60_000);
const agendamentoPorIp = new LimitadorDeTentativas(6, 30 * 60_000);
const agendamentoPorTelefone = new LimitadorDeTentativas(3, 24 * 60 * 60_000);

function ipDaRequisicao(): string {
  const h = getRequest()?.headers;
  return (h?.get("x-forwarded-for")?.split(",")[0] ?? h?.get("x-real-ip") ?? "desconhecido").trim();
}

/** Grade das próximas aulas em que dá para marcar (adulto ou kids). Pública. */
export const gradeExperimentalFn = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) => z.object({ tipo: z.enum(["adulto", "kids"]) }).parse(d))
  .handler(async ({ data }) => {
    if (!leituraPorIp.tentar(ipDaRequisicao())) throw new Error("Muitas consultas. Aguarde alguns minutos.");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { carregarGrade } = await import("./experimental.server");
    return carregarGrade(supabaseAdmin, data.tipo);
  });

/** Marca a aula experimental. Pública, com consentimento para contato por WhatsApp. */
export const agendarExperimentalFn = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) =>
    z
      .object({
        classId: z.string().uuid(),
        data: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
        tipo: z.enum(["adulto", "kids"]),
        alunoNome: z.string().min(3).max(120),
        idade: z.number().int().min(3).max(99).nullable().optional(),
        contatoNome: z.string().min(3).max(120),
        telefone: z.string().min(8).max(25),
        email: z.string().max(255).optional(),
        consentimento: z.literal(true),
        /** Campo-isca: pessoas não veem, robôs preenchem. */
        site: z.string().max(0).optional(),
        /** Origem do anúncio (Pixel/UTM). Sanitizado no servidor; lixo vira "sem dado". */
        rastreio: z.unknown().optional(),
      })
      .parse(d),
  )
  .handler(async ({ data }) => {
    const ip = ipDaRequisicao();
    const digitos = data.telefone.replace(/\D/g, "");
    if (!agendamentoPorIp.tentar(ip) || !agendamentoPorTelefone.tentar(digitos)) {
      return { ok: false as const, erro: "Muitas tentativas. Aguarde um pouco ou fale com a recepção." };
    }
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { agendarAula, ExperimentalError } = await import("./experimental.server");
    try {
      const r = await agendarAula(
        supabaseAdmin,
        { classId: data.classId, data: data.data, tipo: data.tipo, alunoNome: data.alunoNome, idade: data.idade ?? null, contatoNome: data.contatoNome, telefone: data.telefone, email: data.email ?? null },
        { siteUrl: process.env["PUBLIC_SITE_URL"] },
      );
      // Conversão "Lead" para o Meta (Pixel + API). Nunca falha o agendamento.
      const { enviarLeadSemFalhar } = await import("./meta-capi.server");
      await enviarLeadSemFalhar(supabaseAdmin as any, {
        experimentalId: r.id,
        nome: data.contatoNome,
        telefone: data.telefone,
        email: data.email,
        rastreio: data.rastreio,
        origem: { ip, userAgent: getRequest()?.headers.get("user-agent") },
      });
      return { ok: true as const, ...r };
    } catch (e) {
      if (e instanceof ExperimentalError) return { ok: false as const, erro: e.message };
      console.error("[experimental] falha ao agendar:", (e as Error).message);
      return { ok: false as const, erro: "Não consegui agendar agora. Tente de novo em instantes ou chame a recepção." };
    }
  });

// ---------------------------------------------------------------- área logada (administração e professor)

async function acesso(context: { userId: string }, admin: any): Promise<{ admin: boolean; teacherId: string | null }> {
  const { data: papeis } = await admin.from("user_roles").select("role").eq("user_id", context.userId);
  const roles = ((papeis ?? []) as Array<{ role: string }>).map((r) => r.role);
  const ehAdmin = roles.includes("admin") || roles.includes("admin_master");
  if (ehAdmin) return { admin: true, teacherId: null };
  if (!roles.includes("teacher")) throw new Error("Acesso negado.");
  const { data: t } = await admin.from("teachers").select("id").eq("user_id", context.userId).maybeSingle();
  return { admin: false, teacherId: (t as { id: string } | null)?.id ?? null };
}

/** Aulas experimentais (últimos 7 dias e próximos 30). O professor vê só as das turmas dele. */
export const listarExperimentaisFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { brtParts } = await import("@/lib/brt");
    const admin: any = supabaseAdmin;
    const a = await acesso(context, admin);
    const hoje = brtParts(new Date()).todayISO;
    const de = new Date(Date.now() - 7 * 86_400_000).toISOString().slice(0, 10);
    const ate = new Date(Date.now() + 30 * 86_400_000).toISOString().slice(0, 10);
    const q = admin
      .from("aulas_experimentais")
      .select("id, data, para_kids, aluno_nome, idade, contato_nome, telefone, email, status, class_id, classes(name, start_time, teacher_id)")
      .gte("data", de)
      .lte("data", ate)
      .order("data", { ascending: true });
    const { data, error } = await q;
    if (error) throw error;
    const linhas = ((data ?? []) as any[]).filter((l) => a.admin || (a.teacherId !== null && l.classes?.teacher_id === a.teacherId));
    return { hoje, aulas: linhas.map((l) => ({ id: l.id as string, data: l.data as string, kids: !!l.para_kids, aluno: l.aluno_nome as string, idade: (l.idade ?? null) as number | null, contato: l.contato_nome as string, telefone: l.telefone as string, email: (l.email ?? null) as string | null, status: l.status as string, turma: (l.classes?.name ?? "") as string, hora: String(l.classes?.start_time ?? "").slice(0, 5) })) };
  });

export const atualizarExperimentalFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ id: z.string().uuid(), status: z.enum(["compareceu", "faltou", "cancelada", "matriculou"]) }).parse(d))
  .handler(async ({ data, context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const admin: any = supabaseAdmin;
    const a = await acesso(context, admin);
    if (!a.admin) {
      // Professor só mexe nas aulas da própria turma.
      const { data: aula } = await admin.from("aulas_experimentais").select("classes(teacher_id)").eq("id", data.id).maybeSingle();
      if (!a.teacherId || (aula as any)?.classes?.teacher_id !== a.teacherId) throw new Error("Aula não encontrada.");
      if (data.status === "matriculou") throw new Error("Acesso negado.");
    }
    const { atualizarStatusExperimental, ExperimentalError } = await import("./experimental.server");
    try {
      await atualizarStatusExperimental(admin, data.id, data.status);
    } catch (e) {
      if (e instanceof ExperimentalError) throw new Error(e.message);
      throw e;
    }
    return { ok: true as const };
  });
