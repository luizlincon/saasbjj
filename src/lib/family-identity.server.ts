// Server-only: identidade familiar (Fase 4).
// Resolve a identidade do filho DENTRO do contexto do responsável e conecta
// os papéis (students / guardians) à identidade central `people`.
import { normalizeName } from "@/lib/name-utils";
import { getOrCreatePerson } from "@/lib/people-utils";

/**
 * Resolve a `people` de um filho.
 * Ordem: CPF do filho > (dentro da família) nome normalizado + nascimento > criar.
 * Nome + nascimento NUNCA é usado globalmente — apenas entre os filhos já
 * relacionados ao responsável.
 */
export async function getOrCreateChildPerson(
  client: any,
  guardianPersonId: string,
  child: { full_name: string; birth_date?: string | null; cpf?: string | null; phone?: string | null; email?: string | null },
  forceNew?: boolean
): Promise<{ personId: string; possibleDuplicate: boolean; candidates?: any[] }> {

  const cpf = child.cpf?.replace(/\D/g, "") || null;
  const name = normalizeName(child.full_name);

  if (cpf) {
    const { data: byCpf } = await client.from("people").select("id").eq("cpf", cpf).maybeSingle();
    if (byCpf) return { personId: byCpf.id as string, possibleDuplicate: false };
  }

  if (forceNew) {
    const personId = await getOrCreatePerson(
      {
        full_name: name,
        ...(child.birth_date ? { birth_date: child.birth_date } : {}),
        ...(cpf ? { cpf } : {}),
        phone: child.phone ?? null,
        email: child.email ?? null,
        user_id: null,
      },
      client,
    );
    return { personId, possibleDuplicate: false };
  }

  // Contexto familiar: filhos já vinculados a este responsável
  const { data: rels } = await client
    .from("family_relationships")
    .select("child_person_id")
    .eq("parent_person_id", guardianPersonId);

  const childIds = (rels ?? []).map((r: any) => r.child_person_id);
  if (childIds.length) {
    const { data: candidates } = await client
      .from("people")
      .select("id, full_name, birth_date")
      .in("id", childIds);

    const matches = (candidates ?? []).filter(
      (p: any) =>
        normalizeName(p.full_name) === name &&
        (!child.birth_date || !p.birth_date || p.birth_date === child.birth_date),
    );

    if (matches.length === 1) return { personId: matches[0].id as string, possibleDuplicate: false };
    if (matches.length > 1) {
      // Ambiguidade: retorna os candidatos para decisão
      return { 
        personId: matches[0].id as string, 
        possibleDuplicate: true,
        candidates: matches
      };
    }
  }


  const personId = await getOrCreatePerson(
    {
      full_name: name,
      ...(child.birth_date ? { birth_date: child.birth_date } : {}),
      ...(cpf ? { cpf } : {}),
      phone: child.phone ?? null,
      email: child.email ?? null,
      user_id: null,
    },
    client,
  );

  return { personId, possibleDuplicate: false };
}

/**
 * Vincula um `students.people_id` resolvido no servidor.
 * O frontend nunca escolhe o people_id: só informa o studentId, e o servidor
 * valida a posse antes de gravar.
 */
export async function linkStudentToPerson(
  client: any,
  studentId: string,
  personId: string,
  authUserId: string | null,
): Promise<"linked" | "already" | "denied"> {
  const { data: student } = await client
    .from("students")
    .select("id, user_id, people_id")
    .eq("id", studentId)
    .maybeSingle();
  if (!student) return "denied";

  if (student.people_id) {
    return student.people_id === personId ? "already" : "denied";
  }

  if (student.user_id && authUserId && student.user_id !== authUserId) return "denied";

  if (!student.user_id && authUserId) {
    // Menor de idade: precisa estar vinculado a um responsável do usuário autenticado
    const { data: links } = await client
      .from("guardian_students")
      .select("guardian_id, guardians!inner(user_id)")
      .eq("student_id", studentId);
    const owned = (links ?? []).some((l: any) => l.guardians?.user_id === authUserId);
    if (!owned) return "denied";
  }

  const { error } = await client.from("students").update({ people_id: personId }).eq("id", studentId);
  return error ? "denied" : "linked";
}

/** Vincula um `guardians.people_id` resolvido no servidor. */
export async function linkGuardianToPerson(
  client: any,
  guardianId: string,
  personId: string,
  authUserId: string | null,
): Promise<"linked" | "already" | "denied"> {
  const { data: guardian } = await client
    .from("guardians")
    .select("id, user_id, people_id")
    .eq("id", guardianId)
    .maybeSingle();
  if (!guardian) return "denied";

  if (guardian.people_id) {
    return guardian.people_id === personId ? "already" : "denied";
  }
  if (guardian.user_id && authUserId && guardian.user_id !== authUserId) return "denied";

  const { error } = await client.from("guardians").update({ people_id: personId }).eq("id", guardianId);
  return error ? "denied" : "linked";
}
