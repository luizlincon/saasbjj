import type { SupabaseClient } from "@supabase/supabase-js";
import {
  ehReferenciaLista,
  idDoPedidoDaReferencia,
  PREFIXO_REFERENCIA_LISTA,
  normalizarModelos,
  podeFechar,
  precoDoPedido,
  resumirLista,
  situacaoDaLista,
  type ModeloDaLista,
  type PedidoResumo,
  type StatusDaLista,
} from "@/lib/compra-coletiva";
import { alunosDoUsuario } from "./frequencia.server";

/**
 * Compra coletiva (lista de rashguard). Tudo aqui é SEPARADO das mensalidades e da loja: lê e grava só `compras_coletivas*` e
 * identifica o PIX no Asaas por `externalReference = lista:<id do pedido>`. O aluno nunca fala com o banco: passa por server
 * functions (service role); preço, prazo e tamanhos são sempre relidos aqui. Quem paga entra na fila na ordem do pagamento.
 */

type Linha = Record<string, any>;

export class ListaInvalida extends Error {}

export interface AsaasLista {
  getOrCreateCustomer(d: { name: string; cpfCnpj: string; email: string | undefined; mobilePhone: string | undefined }): Promise<{ id: string }>;
  createPayment(d: { customer: string; billingType: "PIX"; value: number; dueDate: string; description: string; externalReference: string }): Promise<{
    id: string;
    pixQrCode?: string | null;
    pixCopyPaste?: string | null;
    invoiceUrl?: string | null;
  }>;
  deletePayment(id: string): Promise<unknown>;
}

const soDigitos = (v: unknown) => String(v ?? "").replace(/\D/g, "");
const centavos = (v: number) => Math.round(v * 100) / 100;
const modelosDe = (l: Linha): ModeloDaLista[] => normalizarModelos(Array.isArray(l["modelos"]) ? (l["modelos"] as ModeloDaLista[]) : []);

// ------------------------------------------------------------------------------------------------ aluno

export interface ListaDoAluno {
  id: string;
  titulo: string;
  descricao: string | null;
  imagemUrl: string | null;
  preco: number;
  tamanhos: string[];
  /** Modelos com preço próprio (ex.: manga longa e curta). Vazio = vale `preco`. */
  modelos: ModeloDaLista[];
  minimo: number;
  dataLimite: string;
  pagos: number;
  faltam: number;
  atingiuMinimo: boolean;
  aceitaPedidos: boolean;
  motivo: string | null;
  status: StatusDaLista;
  /** Só os pedidos das pessoas do próprio usuário (ele e os dependentes): nunca os de outros alunos. */
  meusPedidos: Array<{ studentId: string; nome: string; status: PedidoResumo["status"]; tamanho: string | null; modelo: string | null; posicao: number | null }>;
}

async function contarPagos(admin: SupabaseClient, listaIds: string[]): Promise<Map<string, PedidoResumo[]>> {
  const porLista = new Map<string, PedidoResumo[]>();
  if (listaIds.length === 0) return porLista;
  const { data, error } = await admin
    .from("compras_coletivas_pedidos")
    .select("id, lista_id, comprador_nome, tamanho, modelo, valor, status, pago_em")
    .in("lista_id", listaIds);
  if (error) throw error;
  for (const p of (data ?? []) as Linha[]) {
    const arr = porLista.get(p["lista_id"]) ?? [];
    arr.push({ id: p["id"], nome: p["comprador_nome"], tamanho: p["tamanho"], modelo: p["modelo"] ?? null, valor: Number(p["valor"]), status: p["status"], pagoEm: p["pago_em"] });
    porLista.set(p["lista_id"], arr);
  }
  return porLista;
}

export async function listasDoAluno(deps: { admin: SupabaseClient; userId: string; hoje: string }): Promise<{ alunos: Array<{ id: string; nome: string }>; listas: ListaDoAluno[] }> {
  const { admin, userId, hoje } = deps;
  const alunos = await alunosDoUsuario({ supabase: admin, userId });
  const ids = alunos.map((a) => a.id);

  // Listas abertas ao público + as em que o próprio usuário já tem pedido (para ele ver o andamento depois de fechar).
  const [abertas, minhas] = await Promise.all([
    admin.from("compras_coletivas").select("*").eq("ativa", true).eq("status", "aberta"),
    ids.length > 0
      ? admin.from("compras_coletivas_pedidos").select("lista_id").in("student_id", ids).in("status", ["aguardando_pagamento", "pago"])
      : Promise.resolve({ data: [] as Linha[], error: null }),
  ]);
  if (abertas.error) throw abertas.error;
  if (minhas.error) throw minhas.error;
  const idsExtras = [...new Set(((minhas.data ?? []) as Linha[]).map((m) => String(m["lista_id"])))].filter((id) => !((abertas.data ?? []) as Linha[]).some((l) => l["id"] === id));
  const extras = idsExtras.length > 0 ? await admin.from("compras_coletivas").select("*").in("id", idsExtras) : { data: [] as Linha[], error: null };
  if (extras.error) throw extras.error;
  const listasBrutas = [...((abertas.data ?? []) as Linha[]), ...((extras.data ?? []) as Linha[])];

  const pedidos = await contarPagos(admin, listasBrutas.map((l) => String(l["id"])));
  // Pedidos do usuário, para mostrar "pago / aguardando" (precisa do aluno de cada pedido).
  const { data: meus, error: eMeus } =
    ids.length > 0 && listasBrutas.length > 0
      ? await admin.from("compras_coletivas_pedidos").select("id, lista_id, student_id, status, tamanho, modelo").in("student_id", ids).in("lista_id", listasBrutas.map((l) => String(l["id"])))
      : { data: [] as Linha[], error: null };
  if (eMeus) throw eMeus;
  const nomeDoAluno = new Map(alunos.map((a) => [a.id, a.full_name]));

  const listas: ListaDoAluno[] = listasBrutas
    .map((l) => {
      const resumo = resumirLista(pedidos.get(String(l["id"])) ?? []);
      const sit = situacaoDaLista({ ativa: !!l["ativa"], status: l["status"], dataLimite: l["data_limite"], hoje, pagos: resumo.pagos, minimo: Number(l["minimo"]) });
      const posicaoPorPedido = new Map(resumo.fila.map((p) => [p.id, p.posicao]));
      return {
        id: String(l["id"]),
        titulo: String(l["titulo"]),
        descricao: l["descricao"] ?? null,
        imagemUrl: l["imagem_url"] ?? null,
        preco: Number(l["preco"]),
        tamanhos: (l["tamanhos"] ?? []) as string[],
        modelos: modelosDe(l),
        minimo: Number(l["minimo"]),
        dataLimite: String(l["data_limite"]),
        pagos: resumo.pagos,
        faltam: sit.faltam,
        atingiuMinimo: sit.atingiuMinimo,
        aceitaPedidos: sit.aceitaPedidos,
        motivo: sit.motivo,
        status: l["status"] as StatusDaLista,
        meusPedidos: ((meus ?? []) as Linha[])
          .filter((m) => m["lista_id"] === l["id"])
          .map((m) => ({ studentId: String(m["student_id"]), nome: nomeDoAluno.get(m["student_id"]) ?? "", status: m["status"], tamanho: m["tamanho"] ?? null, modelo: m["modelo"] ?? null, posicao: posicaoPorPedido.get(String(m["id"])) ?? null })),
      };
    })
    .sort((a, b) => a.dataLimite.localeCompare(b.dataLimite));
  return { alunos: alunos.map((a) => ({ id: a.id, nome: a.full_name })), listas };
}

export interface PedidoDaListaCriado {
  pedidoId: string;
  valor: number;
  paymentId: string;
  pixQrCode: string | null;
  pixCopyPaste: string | null;
  invoiceUrl: string | null;
}

interface Pagador {
  full_name: string;
  cpf: string | null;
  email: string | null;
  phone: string | null;
}

/** Maior de idade paga por si; menor, o responsável pagador mais antigo (mesma regra da cobrança em massa). */
function escolherPagador(aluno: Linha): Pagador | null {
  if (!aluno["is_minor"]) return aluno as Pagador;
  const pagadores = ((aluno["guardian_students"] ?? []) as Linha[])
    .filter((gs) => gs["is_payer"] && gs["guardians"])
    .sort((a, b) => String(a["created_at"]).localeCompare(String(b["created_at"])) || String(a["id"]).localeCompare(String(b["id"])));
  return (pagadores[0]?.["guardians"] as Pagador | undefined) ?? null;
}

export async function criarPedidoDaLista(
  deps: { admin: SupabaseClient; asaas: AsaasLista; userId: string; hoje: string },
  entrada: { listaId: string; studentId: string; tamanho: string | null; modelo?: string | null },
): Promise<PedidoDaListaCriado> {
  const { admin, asaas, userId, hoje } = deps;

  // O aluno tem de ser do próprio usuário (ele ou dependente): o id do navegador nunca basta.
  const meus = await alunosDoUsuario({ supabase: admin, userId });
  if (!meus.some((a) => a.id === entrada.studentId)) throw new ListaInvalida("Aluno não encontrado.");

  const { data: lista, error: eLista } = await admin.from("compras_coletivas").select("*").eq("id", entrada.listaId).maybeSingle();
  if (eLista) throw eLista;
  if (!lista) throw new ListaInvalida("Lista não encontrada.");
  const l = lista as Linha;
  const pedidosDaLista = (await contarPagos(admin, [entrada.listaId])).get(entrada.listaId) ?? [];
  const resumo = resumirLista(pedidosDaLista);
  const sit = situacaoDaLista({ ativa: !!l["ativa"], status: l["status"], dataLimite: l["data_limite"], hoje, pagos: resumo.pagos, minimo: Number(l["minimo"]) });
  if (!sit.aceitaPedidos) throw new ListaInvalida(sit.motivo ?? "Lista indisponível.");

  const tamanhos = (l["tamanhos"] ?? []) as string[];
  const tamanho = entrada.tamanho?.trim().toUpperCase() || null;
  if (tamanhos.length > 0 && (!tamanho || !tamanhos.includes(tamanho))) throw new ListaInvalida("Escolha um tamanho da lista.");
  const tamanhoFinal = tamanhos.length > 0 ? tamanho : null;
  // Preço sempre relido aqui: com modelos, quem manda é o modelo escolhido (o navegador só diz o nome).
  const preco = precoDoPedido(Number(l["preco"]), modelosDe(l), entrada.modelo);
  if (!preco.ok) throw new ListaInvalida(preco.motivo);

  const { data: alunoBruto, error: eAluno } = await admin
    .from("students")
    .select("id, full_name, cpf, email, phone, is_minor, guardian_students(id, created_at, is_payer, guardians(full_name, cpf, email, phone))")
    .eq("id", entrada.studentId)
    .maybeSingle();
  if (eAluno) throw eAluno;
  if (!alunoBruto) throw new ListaInvalida("Aluno não encontrado.");
  const aluno = alunoBruto as Linha;
  const pagador = escolherPagador(aluno);
  if (!pagador) throw new ListaInvalida("Aluno menor sem responsável pagador cadastrado. Fale com a recepção.");
  const cpf = soDigitos(pagador.cpf);
  if (cpf.length !== 11) throw new ListaInvalida("CPF do pagador ausente no cadastro. Fale com a recepção.");

  // Já pagou: não entra duas vezes. Tem pedido aguardando: o PIX antigo é descartado e vale o novo (troca de tamanho, PIX perdido).
  const existentes = pedidosDaLista.length > 0 ? await admin.from("compras_coletivas_pedidos").select("id, status, asaas_payment_id").eq("lista_id", entrada.listaId).eq("student_id", entrada.studentId).in("status", ["aguardando_pagamento", "pago"]) : { data: [] as Linha[], error: null };
  if (existentes.error) throw existentes.error;
  const ativos = (existentes.data ?? []) as Linha[];
  if (ativos.some((p) => p["status"] === "pago")) throw new ListaInvalida("Este aluno já está na lista (pagamento confirmado).");
  for (const antigo of ativos) {
    if (antigo["asaas_payment_id"]) await asaas.deletePayment(String(antigo["asaas_payment_id"])).catch((e) => console.error("[lista] PIX antigo não apagado:", antigo["asaas_payment_id"], (e as Error).message));
    const { error } = await admin.from("compras_coletivas_pedidos").update({ status: "cancelado" }).eq("id", antigo["id"]).eq("status", "aguardando_pagamento");
    if (error) throw error;
  }

  const valor = preco.valor;
  const { data: pedido, error: eIns } = await admin
    .from("compras_coletivas_pedidos")
    .insert({ lista_id: entrada.listaId, student_id: entrada.studentId, comprador_nome: String(aluno["full_name"]), tamanho: tamanhoFinal, modelo: preco.modelo, valor })
    .select("id")
    .single();
  if (eIns || !pedido) {
    if ((eIns as { code?: string } | null)?.code === "23505") throw new ListaInvalida("Este aluno já está na lista.");
    throw eIns ?? new Error("Pedido não criado");
  }
  const pedidoId = String((pedido as Linha)["id"]);

  let paymentId: string | null = null;
  try {
    const cliente = await asaas.getOrCreateCustomer({ name: pagador.full_name, cpfCnpj: cpf, email: pagador.email || undefined, mobilePhone: soDigitos(pagador.phone).replace(/^55/, "") || undefined });
    const pag = await asaas.createPayment({
      customer: cliente.id,
      billingType: "PIX",
      value: valor,
      // Vence no último dia da lista (nunca no passado).
      dueDate: String(l["data_limite"]) >= hoje ? String(l["data_limite"]) : hoje,
      description: `Compra coletiva · ${String(l["titulo"])}`.slice(0, 200),
      externalReference: `${PREFIXO_REFERENCIA_LISTA}${pedidoId}`,
    });
    paymentId = pag.id;
    const { error: eUp } = await admin.from("compras_coletivas_pedidos").update({ asaas_payment_id: pag.id }).eq("id", pedidoId);
    if (eUp) throw eUp;
    return { pedidoId, valor, paymentId: pag.id, pixQrCode: pag.pixQrCode ?? null, pixCopyPaste: pag.pixCopyPaste ?? null, invoiceUrl: pag.invoiceUrl ?? null };
  } catch (e) {
    if (paymentId) await asaas.deletePayment(paymentId).catch((err) => console.error("[lista] cobrança órfã no Asaas:", paymentId, (err as Error).message));
    await admin.from("compras_coletivas_pedidos").delete().eq("id", pedidoId);
    throw e;
  }
}

// ------------------------------------------------------------------------------------------------ webhook

/** Evento do Asaas da compra coletiva. `true` = era da lista (o webhook não segue para mensalidades). */
export async function tratarEventoLista(admin: SupabaseClient, evento: string, pagamento: Linha | null | undefined): Promise<boolean> {
  if (!pagamento || !ehReferenciaLista(pagamento["externalReference"])) return false;
  const pedidoId = idDoPedidoDaReferencia(String(pagamento["externalReference"]));

  switch (evento) {
    case "PAYMENT_RECEIVED":
    case "PAYMENT_CONFIRMED": {
      // Só sai de "aguardando": evento repetido não muda a posição na fila.
      const { data, error } = await admin
        .from("compras_coletivas_pedidos")
        .update({ status: "pago", pago_em: new Date().toISOString() })
        .eq("id", pedidoId)
        .eq("status", "aguardando_pagamento")
        .select("id");
      if (error) throw error;
      if (((data ?? []) as Linha[]).length === 0) {
        // Pago depois de cancelado/fechado (ou repetido): se o pedido não está pago, o dinheiro entrou fora da lista.
        const { data: atual } = await admin.from("compras_coletivas_pedidos").select("status").eq("id", pedidoId).maybeSingle();
        const st = (atual as Linha | null)?.["status"];
        if (st && st !== "pago") console.error("[lista] pagamento recebido para pedido que não está aguardando:", pedidoId, st, "- conferir/estornar no Asaas");
      }
      break;
    }
    case "PAYMENT_DELETED":
    case "PAYMENT_REFUNDED": {
      const { error } = await admin.from("compras_coletivas_pedidos").update({ status: "cancelado" }).eq("id", pedidoId).eq("status", "aguardando_pagamento");
      if (error) throw error;
      // Estorno de quem já estava na fila: sai da lista (a posição dos outros sobe) e a vaga abre.
      if (evento === "PAYMENT_REFUNDED") {
        const { error: e2 } = await admin.from("compras_coletivas_pedidos").update({ status: "reembolsado" }).eq("id", pedidoId).eq("status", "pago");
        if (e2) throw e2;
      }
      break;
    }
    // PAYMENT_OVERDUE: o PIX vence na data limite; quem pagar depois ainda é reconhecido por RECEIVED enquanto o pedido estiver aguardando.
  }
  return true;
}

// ------------------------------------------------------------------------------------------------ super admin

export interface DadosDaLista {
  titulo: string;
  descricao: string | null;
  preco: number;
  tamanhos: string[];
  modelos: ModeloDaLista[];
  imagemUrl: string | null;
  minimo: number;
  dataLimite: string;
}

export async function listarListasAdmin(admin: SupabaseClient, hoje: string) {
  const { data, error } = await admin.from("compras_coletivas").select("*").order("created_at", { ascending: false });
  if (error) throw error;
  const brutas = (data ?? []) as Linha[];
  const pedidos = await contarPagos(admin, brutas.map((l) => String(l["id"])));
  return brutas.map((l) => {
    const resumo = resumirLista(pedidos.get(String(l["id"])) ?? []);
    const sit = situacaoDaLista({ ativa: !!l["ativa"], status: l["status"], dataLimite: l["data_limite"], hoje, pagos: resumo.pagos, minimo: Number(l["minimo"]) });
    return {
      id: String(l["id"]),
      titulo: String(l["titulo"]),
      descricao: (l["descricao"] ?? null) as string | null,
      preco: Number(l["preco"]),
      tamanhos: (l["tamanhos"] ?? []) as string[],
      modelos: modelosDe(l),
      imagemUrl: (l["imagem_url"] ?? null) as string | null,
      minimo: Number(l["minimo"]),
      dataLimite: String(l["data_limite"]),
      ativa: !!l["ativa"],
      status: l["status"] as StatusDaLista,
      pagos: resumo.pagos,
      aguardando: resumo.aguardando,
      arrecadado: resumo.arrecadado,
      faltam: sit.faltam,
      atingiuMinimo: sit.atingiuMinimo,
      prazoVencido: sit.prazoVencido,
    };
  });
}

export async function resumoDaListaAdmin(admin: SupabaseClient, listaId: string) {
  const { data, error } = await admin.from("compras_coletivas_pedidos").select("id, comprador_nome, tamanho, modelo, valor, status, pago_em").eq("lista_id", listaId);
  if (error) throw error;
  return resumirLista(((data ?? []) as Linha[]).map((p) => ({ id: p["id"], nome: p["comprador_nome"], tamanho: p["tamanho"], modelo: p["modelo"] ?? null, valor: Number(p["valor"]), status: p["status"], pagoEm: p["pago_em"] })));
}

export async function salvarLista(admin: SupabaseClient, ator: string, id: string | null, d: DadosDaLista, asaas?: Pick<AsaasLista, "deletePayment">): Promise<string> {
  const modelos = normalizarModelos(d.modelos);
  const campos = {
    titulo: d.titulo.trim(),
    descricao: d.descricao?.trim() || null,
    // Com modelos, `preco` guarda o menor (vitrine "a partir de"); quem manda na cobrança é o modelo.
    preco: modelos.length > 0 ? Math.min(...modelos.map((m) => m.preco)) : centavos(d.preco),
    tamanhos: d.tamanhos,
    modelos,
    imagem_url: d.imagemUrl?.trim() || null,
    minimo: d.minimo,
    data_limite: d.dataLimite,
    updated_at: new Date().toISOString(),
  };
  if (id) {
    // Preço, modelos e tamanhos só mudam enquanto ninguém PAGOU (quem já pagou pagou aquele valor). PIX ainda sem pagamento é descartado.
    const { data: atual, error: e0 } = await admin.from("compras_coletivas").select("preco, tamanhos, modelos, status").eq("id", id).maybeSingle();
    if (e0) throw e0;
    if (!atual) throw new ListaInvalida("Lista não encontrada.");
    if ((atual as Linha)["status"] !== "aberta") throw new ListaInvalida("Lista fechada ou cancelada não pode ser editada.");
    const { data: ativos, error: eC } = await admin.from("compras_coletivas_pedidos").select("id, status").eq("lista_id", id).in("status", ["aguardando_pagamento", "pago"]);
    if (eC) throw eC;
    const pedidos = (ativos ?? []) as Linha[];
    const mudouCondicoes = (centavos(Number((atual as Linha)["preco"])) !== campos.preco || JSON.stringify((atual as Linha)["tamanhos"]) !== JSON.stringify(campos.tamanhos) || JSON.stringify(modelosDe(atual as Linha)) !== JSON.stringify(modelos));
    if (mudouCondicoes && pedidos.length > 0) {
      if (pedidos.some((p) => p["status"] === "pago")) throw new ListaInvalida("Já há quem pagou nesta lista: preço, modelos e tamanhos não podem mais mudar. Dá para mudar a data e o mínimo.");
      // Só PIX gerado e não pago: some, o aluno gera outro com as condições novas.
      if (!asaas) throw new ListaInvalida("Há PIX pendente nesta lista e não deu para descartá-los agora.");
      await cancelarPendentes(admin, asaas, id);
    }
    const { error } = await admin.from("compras_coletivas").update(campos).eq("id", id);
    if (error) throw error;
    return id;
  }
  const { data, error } = await admin.from("compras_coletivas").insert({ ...campos, created_by: ator }).select("id").single();
  if (error || !data) throw error ?? new Error("Lista não criada");
  return String((data as Linha)["id"]);
}

export async function definirAtiva(admin: SupabaseClient, id: string, ativa: boolean): Promise<void> {
  const { data, error } = await admin.from("compras_coletivas").update({ ativa, updated_at: new Date().toISOString() }).eq("id", id).eq("status", "aberta").select("id");
  if (error) throw error;
  if (((data ?? []) as Linha[]).length === 0) throw new ListaInvalida("Só dá para ativar ou desativar uma lista aberta.");
}

/** Cancela os PIX ainda em aberto da lista (best-effort no Asaas; o banco sempre atualiza). */
async function cancelarPendentes(admin: SupabaseClient, asaas: Pick<AsaasLista, "deletePayment">, listaId: string): Promise<number> {
  const { data, error } = await admin.from("compras_coletivas_pedidos").select("id, asaas_payment_id").eq("lista_id", listaId).eq("status", "aguardando_pagamento");
  if (error) throw error;
  const pend = (data ?? []) as Linha[];
  for (const p of pend) {
    if (p["asaas_payment_id"]) await asaas.deletePayment(String(p["asaas_payment_id"])).catch((e) => console.error("[lista] PIX pendente não apagado:", p["asaas_payment_id"], (e as Error).message));
  }
  if (pend.length > 0) {
    const { error: e2 } = await admin.from("compras_coletivas_pedidos").update({ status: "cancelado" }).eq("lista_id", listaId).eq("status", "aguardando_pagamento");
    if (e2) throw e2;
  }
  return pend.length;
}

/** Fecha a lista (só com o mínimo de pagos): desativa para novos e devolve o resumo para o pedido ao fornecedor. */
export async function fecharLista(admin: SupabaseClient, asaas: Pick<AsaasLista, "deletePayment">, id: string, hoje: string) {
  const { data, error } = await admin.from("compras_coletivas").select("*").eq("id", id).maybeSingle();
  if (error) throw error;
  if (!data) throw new ListaInvalida("Lista não encontrada.");
  const l = data as Linha;
  const resumo = await resumoDaListaAdmin(admin, id);
  const sit = situacaoDaLista({ ativa: !!l["ativa"], status: l["status"], dataLimite: l["data_limite"], hoje, pagos: resumo.pagos, minimo: Number(l["minimo"]) });
  const pode = podeFechar(sit, l["status"]);
  if (!pode.ok) throw new ListaInvalida(pode.motivo);
  // Primeiro trava (só sai de "aberta" uma vez), depois descarta os PIX que ficaram sem pagar.
  const { data: fechou, error: eF } = await admin.from("compras_coletivas").update({ status: "fechada", ativa: false, fechada_em: new Date().toISOString(), updated_at: new Date().toISOString() }).eq("id", id).eq("status", "aberta").select("id");
  if (eF) throw eF;
  if (((fechou ?? []) as Linha[]).length === 0) throw new ListaInvalida("A lista já foi fechada.");
  const descartados = await cancelarPendentes(admin, asaas, id);
  return { resumo: await resumoDaListaAdmin(admin, id), pixDescartados: descartados };
}

/** Cancela a lista. Quem já pagou NÃO é estornado aqui: o estorno é feito no Asaas (o webhook marca como reembolsado). */
export async function cancelarLista(admin: SupabaseClient, asaas: Pick<AsaasLista, "deletePayment">, id: string) {
  const { data, error } = await admin.from("compras_coletivas").update({ status: "cancelada", ativa: false, updated_at: new Date().toISOString() }).eq("id", id).eq("status", "aberta").select("id");
  if (error) throw error;
  if (((data ?? []) as Linha[]).length === 0) throw new ListaInvalida("Só dá para cancelar uma lista aberta.");
  const descartados = await cancelarPendentes(admin, asaas, id);
  const resumo = await resumoDaListaAdmin(admin, id);
  return { pixDescartados: descartados, pagosParaEstornar: resumo.pagos };
}
