// Server-only. Nome e endereço (slug) da academia do contexto da requisição. É informação pública (aparece nos links).
import { supabaseAdminBruto } from "@/integrations/supabase/client.server";
import { academiaDoContexto } from "@/lib/tenant.server";

export interface AcademiaPublica {
  nome: string;
  slug: string;
}

export async function academiaAtual(): Promise<AcademiaPublica | null> {
  const id = academiaDoContexto();
  if (!id) return null;
  const { data } = await supabaseAdminBruto.from("academias").select("nome, slug").eq("id", id).maybeSingle();
  return (data as AcademiaPublica | null) ?? null;
}
