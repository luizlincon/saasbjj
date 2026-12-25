// Server-only. Marca pública da academia do contexto da requisição (nome, slug, logo, cor, contato).
// É informação pública (aparece nas páginas da academia). Só devolve a academia DO CONTEXTO —
// nunca lista nem aceita id/slug de fora, para uma academia não exibir (nem sondar) a marca de outra.
import { supabaseAdminBruto } from "@/integrations/supabase/client.server";
import { academiaDoContexto } from "@/lib/tenant.server";
import { sanitizarMarca, type MarcaAcademia } from "@/lib/marca-academia";

export type AcademiaPublica = MarcaAcademia;

export async function academiaAtual(): Promise<AcademiaPublica | null> {
  const id = academiaDoContexto();
  if (!id) return null;
  const completa = await supabaseAdminBruto
    .from("academias")
    .select("nome, slug, logo_url, cor_primaria, whatsapp, endereco")
    .eq("id", id)
    .maybeSingle();
  if (!completa.error) return sanitizarMarca(completa.data as Record<string, unknown> | null);
  // Banco ainda sem as colunas de marca (migration pendente): nome/slug continuam funcionando.
  const basica = await supabaseAdminBruto.from("academias").select("nome, slug").eq("id", id).maybeSingle();
  return sanitizarMarca(basica.data as Record<string, unknown> | null);
}
