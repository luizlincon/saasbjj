// Server-only. Marca e endereço (slug) da academia do contexto da requisição. É informação pública (aparece nas páginas e nos links).
import { supabaseAdminBruto } from "@/integrations/supabase/client.server";
import { academiaDoContexto } from "@/lib/tenant.server";
import { limparMarca, type MarcaEditavel } from "@/lib/academia-marca";

export interface AcademiaPublica {
  nome: string;
  slug: string;
  logoUrl: string | null;
  corPrimaria: string | null;
}

export async function academiaAtual(): Promise<AcademiaPublica | null> {
  const id = academiaDoContexto();
  if (!id) return null;
  // Colunas de marca são da migration da fase 4: sem ela, cai para nome e slug.
  const completo = await (supabaseAdminBruto as any).from("academias").select("nome, slug, logo_url, cor_primaria").eq("id", id).maybeSingle();
  if (!completo.error) {
    const d = completo.data as { nome: string; slug: string; logo_url: string | null; cor_primaria: string | null } | null;
    return d ? { nome: d.nome, slug: d.slug, logoUrl: d.logo_url, corPrimaria: d.cor_primaria } : null;
  }
  const { data } = await supabaseAdminBruto.from("academias").select("nome, slug").eq("id", id).maybeSingle();
  const d = data as { nome: string; slug: string } | null;
  return d ? { ...d, logoUrl: null, corPrimaria: null } : null;
}

/** Só a administração chama (conferido na server function). O id vem do contexto, nunca do navegador. */
export async function salvarMarca(entrada: MarcaEditavel): Promise<void> {
  const id = academiaDoContexto();
  if (!id) throw new Error("Academia não identificada.");
  const m = limparMarca(entrada);
  // `academias` não é escopada: a atualização usa o cliente bruto com o id do contexto.
  const { error } = await (supabaseAdminBruto as any).from("academias").update({ nome: m.nome, logo_url: m.logoUrl, cor_primaria: m.corPrimaria }).eq("id", id);
  if (error) throw error;
}
