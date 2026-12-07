import { createServerFn } from "@tanstack/react-start";
import type { TurmaPublica } from "@/lib/grade-horaria";

/**
 * Grade pública da página inicial: as turmas ATIVAS da aba Turmas (só nome, dias e horário; nada de professor ou aluno).
 * Se o banco falhar, devolve vazio e a página simplesmente não mostra a seção.
 */
export const carregarGradePublicaFn = createServerFn({ method: "GET" }).handler(async (): Promise<TurmaPublica[]> => {
  try {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data, error } = await (supabaseAdmin as any)
      .from("classes")
      .select("name, weekdays, start_time, end_time, age_group")
      .eq("active", true)
      .order("start_time");
    if (error) throw error;
    return (data ?? []) as TurmaPublica[];
  } catch (e) {
    console.error("[grade-publica]", e instanceof Error ? e.message : e);
    return [];
  }
});
