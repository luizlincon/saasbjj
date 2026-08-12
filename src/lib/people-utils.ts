import { supabase } from "@/integrations/supabase/client";
import { normalizeName } from "./name-utils";

export interface PersonMatch {
  id: string;
  full_name: string;
  cpf: string | null;
  confidence: 'high' | 'medium' | 'low';
  reason: string;
}

/**
 * Busca uma pessoa existente com base em múltiplos critérios (C4, C9, C10, C11).
 * Não assume o vínculo, apenas sugere.
 */
export async function findPersonMatch(input: {
  full_name: string;
  cpf?: string;
  email?: string;
  phone?: string;
}): Promise<PersonMatch | null> {
  const cpfClean = input.cpf?.replace(/\D/g, "");
  const name = normalizeName(input.full_name);

  // @ts-ignore - 'identify_person' RPC will be added via migration
  const { data: personId, error } = await supabase.rpc('identify_person', {
    _cpf: cpfClean || undefined,
    _email: input.email || undefined,
    _full_name: name,
    _phone: input.phone || undefined
  });

  if (error) {
    console.error("Error identifying person:", error);
    return null;
  }

  if (personId) {
    // @ts-ignore - 'people' table will be added via migration
    const { data: person } = await (supabase
      .from('people' as any)
      .select('id, full_name, cpf')
      .eq('id', personId)
      .single() as any);
    
    if (person) {
      let confidence: 'high' | 'medium' = 'medium';
      let reason = "Correspondência de nome e contato.";

      if (person.cpf === cpfClean && cpfClean) {
        confidence = 'high';
        reason = "CPF idêntico encontrado.";
      }

      const match: PersonMatch = {
        id: person.id,
        full_name: person.full_name,
        cpf: person.cpf || null,
        confidence,
        reason
      };
      
      return match;
    }
  }

  return null;
}

/**
 * Cria ou recupera uma pessoa garantindo a unicidade.
 *
 * Ordem de resolução de identidade (Fase 3):
 *  1. userId autenticado (fornecido SOMENTE pelo servidor)
 *  2. CPF normalizado
 *  3. criar nova pessoa
 *
 * Nome + nascimento NUNCA identifica automaticamente.
 */
export async function getOrCreatePerson(input: {
  full_name: string;
  birth_date?: string | null;
  cpf?: string | null;
  phone?: string | null;
  email?: string | null;
  user_id?: string | null;
}, client: any = supabase) {
  const name = normalizeName(input.full_name);
  const cpf = input.cpf?.replace(/\D/g, "") || null;
  const userId = input.user_id || null;

  // 1) Identidade autenticada tem prioridade absoluta
  if (userId) {
    const { data: byUser } = await (client
      .from('people' as any)
      .select('id, cpf')
      .eq('user_id', userId)
      .maybeSingle() as any);

    if (byUser) {
      // Completa o CPF se ainda estiver vazio (sem sobrescrever)
      if (cpf && !byUser.cpf) {
        await (client.from('people' as any).update({ cpf }).eq('id', byUser.id) as any);
      }
      return byUser.id as string;
    }
  }

  // 2) CPF como segundo nível de confiança
  if (cpf) {
    const { data: existing } = await (client
      .from('people' as any)
      .select('id, user_id')
      .eq('cpf', cpf)
      .maybeSingle() as any);

    if (existing) {
      // Vincula o user_id autenticado quando a pessoa ainda não possui vínculo
      if (userId && !existing.user_id) {
        await (client.from('people' as any).update({ user_id: userId }).eq('id', existing.id) as any);
      }
      return existing.id as string;
    }
  }

  // 3) Criar nova pessoa
  const { data, error } = await (client
    .from('people' as any)
    .insert({
      full_name: name,
      birth_date: input.birth_date || null,
      cpf,
      phone: input.phone,
      email: input.email,
      user_id: userId
    })
    .select('id')
    .single() as any);

  if (error) throw error;
  return data.id as string;
}

