// Leads: quem deixou dados na academia mas não fechou. Só servidor (o timer de 15 minutos e a ativação da matrícula).
//  - "cadastro_incompleto": matrícula criada (dados gravados) cujo 1º pagamento não saiu em 30 minutos. Quando paga, vira "convertido".
//  - "aula_experimental": criado no agendamento (ver experimental.server.ts).
import type { SupabaseClient } from "@supabase/supabase-js";
import { normalizarTelefone } from "@/lib/whatsapp";

type Linha = Record<string, any>;

/** Tempo para pagar o PIX antes de a pessoa contar como "não finalizou" (evita listar quem ainda está no app do banco). */
export const MINUTOS_PARA_PAGAR = 30;
const LIMITE_POR_CICLO = 200;

export interface ResumoLeads {
  criados: number;
  convertidos: number;
}

/** Cria os leads de matrículas paradas e converte os que já pagaram. Idempotente: um lead por matrícula. */
export async function capturarLeadsDeCadastro(deps: { supabase: SupabaseClient; agora?: Date | undefined }): Promise<ResumoLeads> {
  const { supabase } = deps;
  const agora = deps.agora ?? new Date();
  const limite = new Date(agora.getTime() - MINUTOS_PARA_PAGAR * 60_000).toISOString();

  // 1) Matrículas que continuam pendentes depois do prazo.
  const { data: pendentes, error } = await supabase
    .from("enrollments")
    .select("id, plans(name), students(full_name, phone, email), guardians:payer_guardian_id(full_name, phone, email)")
    .eq("status", "pendente")
    .lte("created_at", limite)
    .order("created_at", { ascending: true })
    .limit(LIMITE_POR_CICLO);
  if (error) throw error;
  const matriculas = (pendentes ?? []) as unknown as Linha[];

  let criados = 0;
  if (matriculas.length) {
    const { data: existentes, error: e2 } = await supabase.from("leads").select("enrollment_id").in("enrollment_id", matriculas.map((m) => m["id"]));
    if (e2) throw e2;
    const jaTem = new Set(((existentes ?? []) as Linha[]).map((l) => l["enrollment_id"]));
    for (const m of matriculas) {
      if (jaTem.has(m["id"])) continue;
      const aluno = m["students"] as Linha | null;
      const pagador = (m["guardians"] as Linha | null) ?? aluno;
      if (!pagador?.["full_name"]) continue;
      const plano = (m["plans"] as Linha | null)?.["name"];
      const detalhe = [plano ? `Plano ${plano}` : null, aluno && pagador !== aluno ? `Aluno: ${aluno["full_name"]}` : null, "Preencheu a matrícula e não pagou"].filter(Boolean).join(" · ");
      const { error: eIns } = await supabase.from("leads").insert({
        origem: "cadastro_incompleto",
        nome: pagador["full_name"],
        telefone: normalizarTelefone(pagador["phone"] ?? aluno?.["phone"]) ?? pagador["phone"] ?? null,
        email: pagador["email"] ?? aluno?.["email"] ?? null,
        detalhe,
        enrollment_id: m["id"],
      });
      // 23505: outro ciclo criou o mesmo lead primeiro (índice único por matrícula): não é erro.
      if (eIns && (eIns as { code?: string }).code !== "23505") throw eIns;
      if (!eIns) criados++;
    }
  }

  // 2) Quem pagou depois vira "convertido" sozinho.
  let convertidos = 0;
  const { data: abertos, error: e3 } = await supabase.from("leads").select("id, enrollment_id").eq("origem", "cadastro_incompleto").in("status", ["novo", "contatado"]).not("enrollment_id", "is", null).limit(500);
  if (e3) throw e3;
  const aberto = (abertos ?? []) as Linha[];
  if (aberto.length) {
    const { data: ativas, error: e4 } = await supabase.from("enrollments").select("id").in("id", aberto.map((l) => l["enrollment_id"])).eq("status", "ativa");
    if (e4) throw e4;
    const ids = new Set(((ativas ?? []) as Linha[]).map((a) => a["id"]));
    const pagos = aberto.filter((l) => ids.has(l["enrollment_id"])).map((l) => l["id"]);
    if (pagos.length) {
      const { error: e5 } = await supabase.from("leads").update({ status: "convertido" }).in("id", pagos);
      if (e5) throw e5;
      convertidos = pagos.length;
    }
  }
  return { criados, convertidos };
}

/**
 * Chamado quando uma matrícula é paga: fecha os leads da própria matrícula na hora (sem esperar o ciclo de 15 minutos). Nunca
 * deve derrubar a ativação: quem chama captura o erro.
 */
export async function converterLeadsDaMatricula(supabase: SupabaseClient, enrollmentId: string): Promise<void> {
  const { error } = await supabase.from("leads").update({ status: "convertido" }).eq("enrollment_id", enrollmentId).in("status", ["novo", "contatado"]);
  if (error) throw error;
}
