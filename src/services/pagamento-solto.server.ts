import type { SupabaseClient } from "@supabase/supabase-js";

/**
 * Pagamento "solto": o Asaas recebeu um PIX que não está amarrado a nenhuma cobrança do portal (QR da autorização do Pix
 * Automático, copia e cola, chave Pix) e criou a cobrança sozinho ("Cobrança gerada automaticamente a partir de Pix recebido").
 *
 * 1) `cobrancasDoMesmoPagador`: diz de quais cobranças candidatas o pagador é o dono. Primeiro pelo código de cliente do Asaas;
 *    se o cadastro não o tem (matrícula em massa, matrícula pela administração e troca de forma de pagamento nunca o gravaram),
 *    pelo CPF do cliente no Asaas contra o CPF do aluno ou de quem paga. Quando acha pelo CPF, grava o código no cadastro.
 * 2) `avisarPagamentoSolto`: se mesmo assim não ligou a nada, avisa o dono para dar baixa (antes só ia para o log do servidor).
 */

export interface AsaasDoPagador {
  buscarCliente(id: string): Promise<{ name?: string | undefined; cpfCnpj?: string | undefined } | null | undefined>;
}

export const soDigitos = (v: unknown) => String(v ?? "").replace(/\D/g, "");

type Pessoa = { id?: string; asaas_customer_id: string | null; cpf: string | null };
type LinhaCobranca = {
  id: string;
  students: (Pessoa & { guardian_students?: Array<{ guardians: Pessoa | null }> | null }) | null;
  enrollments: { guardians: Pessoa | null } | null;
};

/** Pessoas que podem pagar a cobrança: o aluno, o responsável da matrícula e os responsáveis ligados ao aluno. */
function pagadoresDe(c: LinhaCobranca): Array<{ tabela: "students" | "guardians"; pessoa: Pessoa }> {
  const lista: Array<{ tabela: "students" | "guardians"; pessoa: Pessoa }> = [];
  if (c.students) lista.push({ tabela: "students", pessoa: c.students });
  if (c.enrollments?.guardians) lista.push({ tabela: "guardians", pessoa: c.enrollments.guardians });
  for (const gs of c.students?.guardian_students ?? []) if (gs.guardians) lista.push({ tabela: "guardians", pessoa: gs.guardians });
  return lista;
}

export async function cobrancasDoMesmoPagador<T extends { id: string }>(
  admin: SupabaseClient,
  cobrancas: T[],
  cliente: string | undefined,
  asaas: AsaasDoPagador,
): Promise<T[]> {
  if (!cliente || cobrancas.length === 0) return [];
  const { data, error } = await admin
    .from("charges")
    .select(
      "id, students(id, asaas_customer_id, cpf, guardian_students(guardians(id, asaas_customer_id, cpf))), enrollments(guardians:payer_guardian_id(id, asaas_customer_id, cpf))",
    )
    .in("id", cobrancas.map((c) => c.id));
  if (error) throw error;
  const linhas = (data ?? []) as unknown as LinhaCobranca[];

  const aprovadas = new Set<string>();
  for (const l of linhas) if (pagadoresDe(l).some((p) => p.pessoa.asaas_customer_id === cliente)) aprovadas.add(l.id);
  if (aprovadas.size > 0) return cobrancas.filter((c) => aprovadas.has(c.id));

  // Ninguém tem esse código: confere pelo CPF do cliente no Asaas. Falha na consulta = não vincula (a baixa manual resolve).
  let cpf = "";
  try {
    cpf = soDigitos((await asaas.buscarCliente(cliente))?.cpfCnpj);
  } catch (e) {
    console.error("[webhook] não consegui consultar o cliente do Asaas:", cliente, e);
  }
  if (cpf.length !== 11 && cpf.length !== 14) return [];
  const curados = new Map<string, "students" | "guardians">();
  for (const l of linhas) {
    const donos = pagadoresDe(l).filter((p) => soDigitos(p.pessoa.cpf) === cpf);
    if (donos.length === 0) continue;
    aprovadas.add(l.id);
    for (const d of donos) if (d.pessoa.id && !d.pessoa.asaas_customer_id) curados.set(d.pessoa.id, d.tabela);
  }
  // Grava o código no cadastro para os próximos pagamentos acharem direto (só onde está vazio; nunca derruba o webhook).
  for (const [id, tabela] of curados) {
    try {
      await admin.from(tabela).update({ asaas_customer_id: cliente }).eq("id", id).is("asaas_customer_id", null);
    } catch (e) {
      console.error("[webhook] não gravei o cliente do Asaas:", tabela, id, e);
    }
  }
  return cobrancas.filter((c) => aprovadas.has(c.id));
}

/** PIX que o Asaas converteu em cobrança sozinho: sem referência do portal e com a descrição padrão dele. */
export function ehPixSolto(payment: { externalReference?: unknown; description?: unknown } | null | undefined): boolean {
  const ref = typeof payment?.externalReference === "string" ? payment.externalReference.trim() : "";
  const desc = typeof payment?.description === "string" ? payment.description : "";
  return ref === "" && /^cobran[cç]a gerada automaticamente/i.test(desc.trim());
}

const brl = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

export interface Candidato {
  aluno: string;
  vencimento: string;
}

const MAX_CANDIDATOS_NO_AVISO = 5;

export function textoDoPagamentoSolto(e: { nome: string; valor: number; data: string | null; candidatos?: Candidato[] }): string {
  const quando = e.data ? ` em ${e.data.slice(8, 10)}/${e.data.slice(5, 7)}/${e.data.slice(0, 4)}` : "";
  const base =
    `⚠️ Pagamento recebido sem cobrança: ${brl(e.valor)} de ${e.nome}${quando}. ` +
    `Não consegui ligar a nenhuma mensalidade em aberto. Abra a ficha do aluno e dê baixa manual na mensalidade correta.`;
  const lista = e.candidatos ?? [];
  if (lista.length === 0) return `${base} Nenhuma mensalidade em aberto tem exatamente esse valor.`;
  const itens = lista
    .slice(0, MAX_CANDIDATOS_NO_AVISO)
    .map((c) => `• ${c.aluno} (venc. ${c.vencimento.slice(8, 10)}/${c.vencimento.slice(5, 7)})`)
    .join("\n");
  const mais = lista.length > MAX_CANDIDATOS_NO_AVISO ? `\n… e mais ${lista.length - MAX_CANDIDATOS_NO_AVISO}.` : "";
  return `${base}\nMensalidades em aberto de ${brl(e.valor)}:\n${itens}${mais}`;
}

/** Alunos com mensalidade em aberto desse valor exato (mais antigas primeiro): sugestão para a baixa manual, nunca vínculo automático. */
export async function candidatosDaBaixa(admin: SupabaseClient, valor: number): Promise<Candidato[]> {
  const { data, error } = await admin
    .from("charges")
    .select("due_date, students(full_name)")
    .in("status", ["pendente", "vencido"])
    .is("product_id", null)
    .eq("amount", valor)
    .order("due_date", { ascending: true })
    .limit(30);
  if (error) throw error;
  // Uma linha por aluno (a mais antiga): a lista é para achar a pessoa, não para listar as 12 parcelas futuras de cada um.
  const vistos = new Set<string>();
  const lista: Candidato[] = [];
  for (const c of (data ?? []) as unknown as Array<{ due_date: string; students: { full_name: string } | null }>) {
    const nome = c.students?.full_name;
    if (!nome || vistos.has(nome)) continue;
    vistos.add(nome);
    lista.push({ aluno: nome, vencimento: c.due_date });
  }
  return lista;
}

/** Avisa o dono. Nunca lança: o webhook do Asaas não pode falhar por causa de um aviso. */
export async function avisarPagamentoSolto(
  payment: { id?: string; value?: number; customer?: string; paymentDate?: string | null; externalReference?: unknown; description?: unknown },
  deps: { asaas: AsaasDoPagador; avisar: ((texto: string, chave: string) => Promise<void>) | null; candidatos?: (valor: number) => Promise<Candidato[]> },
): Promise<boolean> {
  try {
    if (!payment?.id || !ehPixSolto(payment) || !deps.avisar) return false;
    let nome = "pagador não identificado";
    try {
      const c = payment.customer ? await deps.asaas.buscarCliente(payment.customer) : null;
      if (c?.name) nome = c.name;
    } catch {
      /* segue com o nome genérico */
    }
    const valor = Number(payment.value ?? 0);
    let candidatos: Candidato[] = [];
    try {
      candidatos = deps.candidatos ? await deps.candidatos(valor) : [];
    } catch {
      /* sem sugestões: o aviso sai igual */
    }
    await deps.avisar(textoDoPagamentoSolto({ nome, valor, data: payment.paymentDate ?? null, candidatos }), `solto:${payment.id}`);
    return true;
  } catch (e) {
    console.error("[webhook] aviso de pagamento solto falhou:", e instanceof Error ? e.message : e);
    return false;
  }
}
