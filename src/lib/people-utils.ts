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
 */
export async function getOrCreatePerson(input: {
  full_name: string;
  birth_date?: string;
  cpf?: string;
  phone?: string | null;
  email?: string | null;
  user_id?: string | null;
}, client: any = supabase) {
  const name = normalizeName(input.full_name);
  const cpf = input.cpf?.replace(/\D/g, "") || null;

  // Tentar encontrar por CPF primeiro (C9)
  if (cpf) {
    // @ts-ignore
    const { data: existing } = await (client
      .from('people' as any)
      .select('id')
      .eq('cpf', cpf)
      .maybeSingle() as any);
    
    if (existing) return existing.id;
  }

  // Se logado, tentar encontrar por user_id
  if (input.user_id) {
    // @ts-ignore
    const { data: existing } = await (client
      .from('people' as any)
      .select('id')
      .eq('user_id', input.user_id)
      .maybeSingle() as any);
    
    if (existing) return existing.id;
  }

  // Criar nova pessoa
  // @ts-ignore
  const { data, error } = await (client
    .from('people' as any)
    .insert({
      full_name: name,
      birth_date: input.birth_date || null,
      cpf,
      phone: input.phone,
      email: input.email,
      user_id: input.user_id
    })
    .select('id')
    .single() as any);

  if (error) throw error;
  return data.id as string;
}
