// Server-only. Webhooks do Asaas não trazem usuário: a academia vem do REGISTRO que o pagamento paga.
// Usa o cliente BRUTO (precisa achar a academia antes de haver contexto); devolve só o id.
import type { SupabaseClient } from "@supabase/supabase-js";
import { supabaseAdminBruto } from "@/integrations/supabase/client.server";

type Cliente = Pick<SupabaseClient, "from">;

interface PagamentoDoAsaas {
  id?: string;
  externalReference?: string | null;
  customer?: string | null;
  pixAutomaticAuthorizationId?: string | null;
}

/** Referências `prefixo:<id>` -> tabela do registro dono. */
const POR_REFERENCIA: Record<string, string> = {
  loja: "loja_pedidos",
  lista: "compras_coletivas_pedidos",
  consorcio: "consortium_installments",
  grupo: "pagamentos_agrupados",
};

/** Procura o pagamento pelo id do Asaas nestas tabelas, na ordem. */
const POR_ID_DO_PAGAMENTO = ["charges", "pagamentos_agrupados", "loja_pedidos", "compras_coletivas_pedidos", "consortium_installments"];

async function academiaDe(admin: Cliente, tabela: string, coluna: string, valor: string): Promise<string | null> {
  const { data, error } = await admin.from(tabela).select("academia_id").eq(coluna, valor).limit(1).maybeSingle();
  if (error || !data) return null;
  return ((data as { academia_id?: string }).academia_id) ?? null;
}

/** Academia de um aluno (chamadas de máquina que só trazem o id do aluno, como o reconhecimento facial). */
export async function academiaDoAluno(studentId: string, admin: Cliente = supabaseAdminBruto as unknown as Cliente): Promise<string | null> {
  return academiaDe(admin, "students", "id", studentId);
}

/** Academia do pedido da YouDraw (aviso de entrega): pela nossa referência `loja:<id>` ou pelo id do pedido na YouDraw. */
export async function academiaDoAvisoYouDraw(corpoBruto: string, admin: Cliente = supabaseAdminBruto as unknown as Cliente): Promise<string | null> {
  type PedidoYd = { id?: unknown; external_reference?: unknown };
  let pedido: PedidoYd | null;
  try {
    pedido = (JSON.parse(corpoBruto)?.data?.order ?? null) as PedidoYd | null;
  } catch {
    return null;
  }
  if (!pedido) return null;
  const ref = pedido.external_reference;
  if (typeof ref === "string" && /^loja:[0-9a-f-]{36}$/i.test(ref)) {
    const achada = await academiaDe(admin, "loja_pedidos", "id", ref.slice(5));
    if (achada) return achada;
  }
  if (pedido.id !== undefined && pedido.id !== null) return academiaDe(admin, "loja_pedidos", "youdraw_pedido_id", String(pedido.id));
  return null;
}

/** Academia dona do pagamento, ou null (pagamento de outro projeto da mesma conta do Asaas, ou ainda sem vínculo). */
export async function academiaDoPagamento(
  pagamento: PagamentoDoAsaas | null | undefined,
  admin: Cliente = supabaseAdminBruto as unknown as Cliente,
): Promise<string | null> {
  if (!pagamento) return null;
  const ref = typeof pagamento.externalReference === "string" ? pagamento.externalReference : "";
  const m = /^([a-z]+):(.+)$/.exec(ref);
  const tabelaDaRef = m ? POR_REFERENCIA[m[1]!] : undefined;
  if (m && tabelaDaRef) {
    const achada = await academiaDe(admin, tabelaDaRef, "id", m[2]!);
    if (achada) return achada;
  }
  if (pagamento.id) {
    for (const tabela of POR_ID_DO_PAGAMENTO) {
      const achada = await academiaDe(admin, tabela, "asaas_payment_id", pagamento.id);
      if (achada) return achada;
    }
  }
  // 1º pagamento do Pix Automático (QR da autorização) e PIX solto: pela autorização ou pelo cliente do Asaas.
  if (pagamento.pixAutomaticAuthorizationId) {
    const achada = await academiaDe(admin, "enrollments", "pix_automatic_authorization_id", pagamento.pixAutomaticAuthorizationId);
    if (achada) return achada;
  }
  if (pagamento.customer) {
    const achada = await academiaDe(admin, "asaas_customers", "asaas_customer_id", pagamento.customer);
    if (achada) return achada;
  }
  return null;
}
