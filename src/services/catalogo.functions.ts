// Catálogo da matrícula pública. Lido no servidor porque o cliente anônimo só enxerga dados quando existe UMA academia;
// o supabaseAdmin filtra pela academia da requisição (link `?a=` ou usuário logado). Só colunas públicas e itens ativos.
import { createServerFn } from "@tanstack/react-start";

export const planosDaMatriculaFn = createServerFn({ method: "GET" }).handler(async () => {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { data, error } = await supabaseAdmin
    .from("plans")
    .select("id, code, name, description, weekly_frequency, unlimited, plan_prices(cycle, monthly_amount, total_amount, months)")
    .eq("active", true)
    .order("sort_order");
  if (error) throw new Error("Não foi possível carregar os planos.");
  return data;
});

export const turmasDaMatriculaFn = createServerFn({ method: "GET" }).handler(async () => {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { data, error } = await supabaseAdmin
    .from("classes")
    .select("id, name, weekdays, start_time, age_group")
    .eq("active", true)
    .order("start_time");
  if (error) throw new Error("Não foi possível carregar as turmas.");
  return data;
});

export const contratoDaMatriculaFn = createServerFn({ method: "GET" }).handler(async () => {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { data } = await supabaseAdmin.from("contracts").select("id, title, body, version").eq("active", true).limit(1).maybeSingle();
  return data;
});
