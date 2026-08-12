import type { SupabaseClient } from "@supabase/supabase-js";

// Esta é a folha do servidor. Não deve ser importada pelo client.
// Ela contém a lógica que utiliza o Supabase client ou admin com privilégios.

type Ctx = { supabase: SupabaseClient<any>; userId: string; email?: string | undefined };

export async function enrollFacialProfileInternal(params: {
  ctx: Ctx;
  studentId: string;
  termVersion: string;
  consentGiven: boolean;
  descriptor: any;
  photoUrl?: string | null;
  ip: string;
  userAgent: string;
}) {
  const { ctx, studentId, termVersion, consentGiven, descriptor, photoUrl, ip, userAgent } = params;
  const supabase = ctx.supabase;
  const user = { id: ctx.userId, email: ctx.email };

  const { data: roleData } = await supabase
    .from("user_roles")
    .select("role")
    .eq("user_id", user.id)
    .in("role", ["admin", "admin_master"])
    .maybeSingle();

  if (!roleData) throw new Error("Sem permissão administrativa");

  // 1.1 Validar Student e PeopleID
  const { data: student, error: studentErr } = await supabase
    .from("students")
    .select("id, people_id, full_name")
    .eq("id", studentId)
    .single();
  
  if (studentErr || !student) throw new Error("Aluno não encontrado");
  if (!student.people_id) throw new Error("Aluno sem identificação centralizada (people_id)");

  // 2. Registrar o consentimento
  const { error: consentErr } = await supabase.from("facial_consents").insert({
    student_id: studentId,
    term_version: termVersion,
    consent_given: consentGiven,
    ip_address: ip,
    user_agent: userAgent,
    // performed_by não existe na tabela original, vamos usar o logs de auditoria para o admin
  });

  if (consentErr) throw consentErr;

  // 3. Upsert no perfil facial (O trigger cuidará de desativar o anterior)
  const { data: profile, error: profileErr } = await supabase
    .from("facial_profiles")
    .upsert({
      student_id: studentId,
      descriptor: descriptor,
      photo_url: photoUrl || null,
      consent_given: consentGiven,
      consent_at: new Date().toISOString(),
      active: true,
      status: 'ativo',
      algorithm_version: 'v1'
    })
    .select()
    .single();

  if (profileErr) throw profileErr;

  // 4. Auditoria
  await supabase.from("biometric_audit_logs").insert({
    student_id: studentId,
    action: 'enroll',
    performed_by: user.id,
    details: { 
      profile_id: profile.id,
      admin_name: user.email,
      procedure: termVersion.includes('admin') ? 'admin_enrollment' : 'manual'
    }
  });

  return { success: true, profileId: profile.id };
}

export async function deactivateBiometricsInternal(ctx: Ctx, studentId: string) {
  const supabase = ctx.supabase;
  const user = { id: ctx.userId, email: ctx.email };

  // Apenas admin
  const { data: roleData } = await supabase
    .from("user_roles")
    .select("role")
    .eq("user_id", user.id)
    .in("role", ["admin", "admin_master"])
    .maybeSingle();

  if (!roleData) throw new Error("Sem permissão administrativa");

  const { error } = await supabase
    .from("facial_profiles")
    .update({ active: false, status: 'desativado' })
    .eq("student_id", studentId);

  if (error) throw error;

  await supabase.from("biometric_audit_logs").insert({
    student_id: studentId,
    action: 'deactivate',
    performed_by: user.id,
    details: { admin_name: user.email }
  });

  return { success: true };
}

