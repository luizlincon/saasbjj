import type { SupabaseClient } from "@supabase/supabase-js";
import { cadastrarRostos } from "./cadastro-rostos.server";
import { vpsEnviarRosto, vpsExcluirBiometria } from "./vps-client.server";

// Esta é a folha do servidor. Não deve ser importada pelo client.
// Ela contém a lógica que utiliza o Supabase client ou admin com privilégios.
//
// A biometria em si (fotos e vetores) vive na VPS. Aqui ficam só o vínculo (`facial_profiles`),
// o consentimento e a auditoria. Regra de ouro: a VPS é consultada ANTES de qualquer gravação,
// para o portal nunca registrar como "ativo" um perfil cujo rosto não existe lá.

type Ctx = { supabase: SupabaseClient<any>; userId: string; email?: string | undefined };

type VpsEnroll = { enviar: typeof vpsEnviarRosto; excluir: typeof vpsExcluirBiometria };
type VpsDeactivate = { excluir: typeof vpsExcluirBiometria };

async function exigirAdmin(ctx: Ctx): Promise<void> {
  const { data: roleData } = await ctx.supabase
    .from("user_roles")
    .select("role")
    .eq("user_id", ctx.userId)
    .in("role", ["admin", "admin_master"])
    // limit(1): quem acumula papéis (ex.: admin e admin_master) não pode ser barrado por erro de várias linhas.
    .limit(1)
    .maybeSingle();
  if (!roleData) throw new Error("Sem permissão administrativa");
}

export async function enrollFacialProfileInternal(params: {
  ctx: Ctx;
  studentId: string;
  termVersion: string;
  /** JPEGs em base64 (3 a 8): frente e com o rosto levemente virado para cada lado. */
  photos: string[];
  ip: string;
  userAgent: string;
  vps?: VpsEnroll;
}) {
  const { ctx, studentId, termVersion, photos, ip, userAgent } = params;
  const vps = params.vps ?? { enviar: vpsEnviarRosto, excluir: vpsExcluirBiometria };
  const supabase = ctx.supabase;

  await exigirAdmin(ctx);

  // Aluno e identificação centralizada
  const { data: student, error: studentErr } = await supabase
    .from("students")
    .select("id, people_id, full_name")
    .eq("id", studentId)
    .single();

  if (studentErr || !student) throw new Error("Aluno não encontrado");
  if (!student.people_id) throw new Error("Aluno sem identificação centralizada (people_id)");

  // 1. Rostos na VPS (tudo ou nada). Se falhar, nada é gravado no portal.
  const { rostos } = await cadastrarRostos({
    studentId,
    photos,
    enviar: (jpeg) => vps.enviar(studentId, jpeg),
    limpar: () => vps.excluir(studentId),
  });

  // 2. Consentimento
  const { error: consentErr } = await supabase.from("facial_consents").insert({
    student_id: studentId,
    term_version: termVersion,
    consent_given: true,
    ip_address: ip,
    user_agent: userAgent,
  });
  if (consentErr) {
    await vps.excluir(studentId).catch(() => undefined);
    throw consentErr;
  }

  // 3. Vínculo. `student_id` é UNIQUE: recadastro atualiza a linha existente. O trigger
  // `ensure_single_active_facial_profile` continua garantindo um único perfil ativo.
  const { data: profile, error: profileErr } = await supabase
    .from("facial_profiles")
    .upsert(
      {
        student_id: studentId,
        descriptor: null,
        photo_url: null,
        consent_given: true,
        consent_at: new Date().toISOString(),
        active: true,
        status: "ativo",
        algorithm_version: "arcface-vps-v1",
        engine: "arcface-vps",
        rostos,
      },
      { onConflict: "student_id" },
    )
    .select()
    .single();
  if (profileErr) {
    await vps.excluir(studentId).catch(() => undefined);
    throw profileErr;
  }

  // 4. Auditoria
  await supabase.from("biometric_audit_logs").insert({
    student_id: studentId,
    action: "enroll",
    performed_by: ctx.userId,
    details: {
      profile_id: profile.id,
      admin_name: ctx.email,
      rostos,
      procedure: termVersion.includes("admin") ? "admin_enrollment" : "manual",
    },
  });

  return { success: true, profileId: profile.id as string, rostos };
}

export async function deactivateBiometricsInternal(
  ctx: Ctx,
  studentId: string,
  vps: VpsDeactivate = { excluir: vpsExcluirBiometria },
) {
  const supabase = ctx.supabase;

  await exigirAdmin(ctx);

  // Exclusão real na VPS PRIMEIRO. Se falhar, o perfil continua como está: marcar "desativado" com o
  // rosto ainda guardado lá seria mentir sobre o que existe.
  const { removidos } = await vps.excluir(studentId);

  const { error } = await supabase
    .from("facial_profiles")
    .update({ active: false, status: "desativado", rostos: 0 })
    .eq("student_id", studentId);
  if (error) throw error;

  await supabase.from("biometric_audit_logs").insert({
    student_id: studentId,
    action: "deactivate",
    performed_by: ctx.userId,
    details: { admin_name: ctx.email, removidos },
  });

  return { success: true };
}
