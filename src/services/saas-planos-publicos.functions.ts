import { createServerFn } from "@tanstack/react-start";

export interface PlanoPublico {
  codigo: string;
  nome: string;
  precoCentavos: number;
  limiteAlunos: number | null;
}

/** Valores de reserva (os mesmos da migration) para a página inicial nunca ficar sem planos se o banco falhar. */
export const PLANOS_DE_RESERVA: PlanoPublico[] = [
  { codigo: "inicial", nome: "Inicial", precoCentavos: 0, limiteAlunos: 10 },
  { codigo: "star", nome: "Star", precoCentavos: 1599, limiteAlunos: 25 },
  { codigo: "pro", nome: "Pro", precoCentavos: 3999, limiteAlunos: 50 },
  { codigo: "ilimitado", nome: "Ilimitado", precoCentavos: 4999, limiteAlunos: null },
];

/** Planos à venda, lidos de `saas_planos` (público de propósito: é a tabela de preços da página inicial). */
export const planosPublicosFn = createServerFn({ method: "GET" }).handler(async (): Promise<PlanoPublico[]> => {
  try {
    const { supabaseAdminBruto } = await import("@/integrations/supabase/client.server");
    const { data, error } = await supabaseAdminBruto.from("saas_planos").select("codigo, nome, preco_centavos, limite_alunos").eq("ativo", true).order("ordem");
    if (error || !data?.length) return PLANOS_DE_RESERVA;
    return data.map((p) => ({ codigo: p.codigo, nome: p.nome, precoCentavos: p.preco_centavos, limiteAlunos: p.limite_alunos }));
  } catch {
    return PLANOS_DE_RESERVA;
  }
});
