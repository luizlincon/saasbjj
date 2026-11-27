// +Progressive Shop × YouDraw (print on demand): cliente da API, envio do pedido pago e avisos (webhook). Só servidor.
// A chave `YOUDRAW_API_KEY` (yd_live_...) e o segredo `YOUDRAW_WEBHOOK_SECRET` (whsec_...) ficam só no ~/portal/.env da VPS.
// Não há sandbox: todo pedido criado aqui é REAL (não entra em produção enquanto não for pago na YouDraw).
import { createHmac, timingSafeEqual } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { deCentavos, enderecoParaYouDraw, itensParaYouDraw, type Endereco } from "@/lib/youdraw";

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- JSON de API externa, conferido campo a campo
type Linha = Record<string, any>;

export const REFERENCIA_LOJA = "loja:";

export class ErroYouDraw extends Error {
  constructor(
    readonly status: number,
    readonly codigo: string,
    mensagem: string,
  ) {
    super(mensagem);
  }
}

export interface PedidoYouDraw {
  id: string;
  public_code?: string;
  status?: string;
  external_reference?: string | null;
  amounts?: { subtotal_cents?: number; shipping_cents?: number; total_cents?: number };
  shipments?: Array<{
    tracking_code?: string;
    carrier?: string | null;
    tracking_url?: string | null;
  }>;
}

export interface VarianteYouDraw {
  sku: string | null;
  color?: { name?: string | null };
  size?: string | null;
  production_cost?: { amount_cents?: number };
}

/** O que o resto do portal usa da YouDraw (injetável nos testes). */
export interface YouDrawApi {
  cotarFrete(
    cep: string,
    itens: Array<{ sku: string; quantity: number }>,
  ): Promise<{ valorCentavos: number; prazoDias: number | null }>;
  criarPedido(corpo: Linha, chaveIdempotencia: string): Promise<PedidoYouDraw>;
  consultarPedido(id: string): Promise<PedidoYouDraw>;
  listarProdutos(): Promise<Array<{ id: string; nome: string; variantes: VarianteYouDraw[] }>>;
}

const URL_PADRAO = "https://api.youdraw.com.br/api/v1";

/** Cliente da API. `null` quando a chave não está configurada (a entrega em casa fica desligada). */
export function youdrawDoAmbiente(
  env: Record<string, string | undefined> = process.env,
): YouDrawApi | null {
  const chave = env["YOUDRAW_API_KEY"]?.trim();
  if (!chave) return null;
  const base = (env["YOUDRAW_API_URL"]?.trim() || URL_PADRAO).replace(/\/+$/, "");

  async function chamar(
    metodo: "GET" | "POST",
    caminho: string,
    corpo?: unknown,
    idem?: string,
    // eslint-disable-next-line @typescript-eslint/no-explicit-any -- JSON de API externa, conferido campo a campo
  ): Promise<any> {
    const resp = await fetch(base + caminho, {
      method: metodo,
      headers: {
        Authorization: `Bearer ${chave}`,
        Accept: "application/json",
        ...(corpo !== undefined ? { "Content-Type": "application/json" } : {}),
        ...(idem ? { "Idempotency-Key": idem } : {}),
      },
      body: corpo !== undefined ? JSON.stringify(corpo) : null,
      signal: AbortSignal.timeout(10_000),
    });
    const texto = await resp.text();
    // eslint-disable-next-line @typescript-eslint/no-explicit-any -- JSON de API externa, conferido campo a campo
    let json: any = null;
    try {
      json = texto ? JSON.parse(texto) : null;
    } catch {
      /* resposta não JSON: cai no erro abaixo */
    }
    if (!resp.ok) {
      const e = json?.error ?? {};
      const detalhes = e.details ? " " + JSON.stringify(e.details) : "";
      throw new ErroYouDraw(
        resp.status,
        String(e.code ?? "http_" + resp.status),
        String(e.message ?? "Erro na YouDraw") + detalhes,
      );
    }
    return json?.data ?? json;
  }

  return {
    async cotarFrete(cep, itens) {
      const d = await chamar("POST", "/shipping/quotes", { postal_code: cep, items: itens });
      return {
        valorCentavos: Number(d?.amount_cents ?? 0),
        prazoDias: d?.delivery_days == null ? null : Number(d.delivery_days),
      };
    },
    criarPedido: (corpo, chave) => chamar("POST", "/orders", corpo, chave),
    consultarPedido: (id) => chamar("GET", `/orders/${encodeURIComponent(id)}`),
    async listarProdutos() {
      const lista = await chamar("GET", "/products?per_page=100");
      const produtos = (Array.isArray(lista) ? lista : []) as Linha[];
      const saida: Array<{ id: string; nome: string; variantes: VarianteYouDraw[] }> = [];
      for (const p of produtos.slice(0, 60)) {
        const det = await chamar("GET", `/products/${encodeURIComponent(String(p["id"]))}`);
        saida.push({
          id: String(p["id"]),
          nome: String(det?.name ?? p["name"] ?? p["id"]),
          variantes: (det?.variants ?? []) as VarianteYouDraw[],
        });
      }
      return saida;
    },
  };
}

/** Assinatura do aviso da YouDraw: `v1=` + HMAC-SHA256 hex de `timestamp + "." + corpo bruto`, com no máximo 5 min de diferença. */
export function assinaturaValida(p: {
  corpoBruto: string;
  segredo: string;
  timestamp: string | null;
  assinatura: string | null;
  agoraSeg: number;
}): boolean {
  if (!p.timestamp || !p.assinatura || !/^\d{9,12}$/.test(p.timestamp)) return false;
  if (Math.abs(p.agoraSeg - Number(p.timestamp)) > 300) return false;
  const esperado = Buffer.from(
    "v1=" + createHmac("sha256", p.segredo).update(`${p.timestamp}.${p.corpoBruto}`).digest("hex"),
  );
  const recebido = Buffer.from(p.assinatura);
  return recebido.length === esperado.length && timingSafeEqual(recebido, esperado);
}

// ---------------------------------------------------------------- envio do pedido pago

export type ResultadoEnvio =
  { ok: true; youdrawId: string; codigo: string | null } | { ok: false; motivo: string };

/**
 * Cria na YouDraw o pedido de entrega em casa já PAGO pelo cliente. Idempotente: a `youdraw_chave` do pedido é sempre a mesma
 * Idempotency-Key, então repetir (webhook duplicado, botão "reenviar") devolve o mesmo pedido em vez de criar outro.
 * Nunca lança: a falha fica gravada em `youdraw_erro` para a administração reenviar.
 */
export async function enviarPedidoParaYouDraw(
  admin: SupabaseClient,
  yd: YouDrawApi | null,
  pedidoId: string,
): Promise<ResultadoEnvio> {
  const { data, error } = await admin
    .from("loja_pedidos")
    .select("id, nome, cpf, telefone, status, entrega, endereco, youdraw_chave, youdraw_pedido_id")
    .eq("id", pedidoId)
    .maybeSingle();
  if (error) return { ok: false, motivo: error.message };
  const p = data as Linha | null;
  if (!p) return { ok: false, motivo: "Pedido não encontrado." };
  if (p["entrega"] !== "domicilio")
    return { ok: false, motivo: "Pedido é de retirada na academia." };
  if (p["youdraw_pedido_id"])
    return { ok: true, youdrawId: String(p["youdraw_pedido_id"]), codigo: null };
  if (p["status"] !== "pago")
    return { ok: false, motivo: "Pedido ainda não foi pago pelo cliente." };

  const registrarErro = async (motivo: string): Promise<ResultadoEnvio> => {
    await admin
      .from("loja_pedidos")
      .update({ youdraw_erro: motivo.slice(0, 500) })
      .eq("id", pedidoId);
    console.error("[youdraw] pedido", pedidoId, "não enviado:", motivo);
    return { ok: false, motivo };
  };
  if (!yd) return registrarErro("Integração com a YouDraw não configurada (YOUDRAW_API_KEY).");

  const { data: linhas, error: eItens } = await admin
    .from("loja_pedido_itens")
    .select("youdraw_sku, quantidade")
    .eq("pedido_id", pedidoId);
  if (eItens) return registrarErro(eItens.message);
  const itens = itensParaYouDraw(
    ((linhas ?? []) as Linha[])
      .filter((i) => i["youdraw_sku"])
      .map((i) => ({ sku: String(i["youdraw_sku"]), quantidade: Number(i["quantidade"]) })),
  );
  if (itens.length === 0) return registrarErro("Pedido sem itens da YouDraw.");

  const telefone = String(p["telefone"] ?? "").replace(/\D/g, "");
  const corpo = {
    external_reference: `${REFERENCIA_LOJA}${pedidoId}`,
    customer: {
      name: String(p["nome"]),
      document: String(p["cpf"]),
      // E-mail fica de fora de propósito: a comunicação com o cliente é da Progressive. Telefone vai para a transportadora.
      email: null,
      phone: telefone ? `+${telefone.startsWith("55") ? telefone : "55" + telefone}` : null,
      address: enderecoParaYouDraw(p["endereco"] as Endereco),
    },
    items: itens,
    notes: null,
  };

  try {
    const r = await yd.criarPedido(corpo, String(p["youdraw_chave"]));
    const { error: eUp } = await admin
      .from("loja_pedidos")
      .update({
        youdraw_pedido_id: r.id,
        youdraw_codigo: r.public_code ?? null,
        youdraw_status: r.status ?? null,
        youdraw_custo: r.amounts?.total_cents != null ? deCentavos(r.amounts.total_cents) : null,
        youdraw_enviado_em: new Date().toISOString(),
        youdraw_erro: null,
      })
      .eq("id", pedidoId);
    if (eUp)
      console.error(
        "[youdraw] pedido criado na YouDraw mas não gravado aqui:",
        pedidoId,
        r.id,
        eUp.message,
      );
    return { ok: true, youdrawId: r.id, codigo: r.public_code ?? null };
  } catch (e) {
    return registrarErro(
      e instanceof ErroYouDraw ? `${e.codigo}: ${e.message}` : (e as Error).message,
    );
  }
}

// ---------------------------------------------------------------- avisos da YouDraw (webhook)

/** Ordem do andamento: aviso atrasado nunca faz o pedido "voltar" (a YouDraw não garante a ordem de chegada). */
const ETAPA: Record<string, number> = {
  awaiting_art: 1,
  pending_payment: 1,
  paid: 2,
  in_production: 3,
  shipped: 4,
  delivered: 5,
  returned: 6,
  canceled: 6,
};

export type RespostaAviso = { status: number; corpo: Linha };

export async function receberAvisoYouDraw(
  admin: SupabaseClient,
  req: {
    corpoBruto: string;
    entregaId: string | null;
    timestamp: string | null;
    assinatura: string | null;
  },
  segredo: string | undefined,
  agora: Date = new Date(),
): Promise<RespostaAviso> {
  if (!segredo) return { status: 503, corpo: { erro: "nao_configurado" } };
  if (
    !assinaturaValida({
      corpoBruto: req.corpoBruto,
      segredo,
      timestamp: req.timestamp,
      assinatura: req.assinatura,
      agoraSeg: Math.floor(agora.getTime() / 1000),
    })
  )
    return { status: 401, corpo: { erro: "assinatura_invalida" } };

  let evento: Linha;
  try {
    evento = JSON.parse(req.corpoBruto) as Linha;
  } catch {
    return { status: 400, corpo: { erro: "json_invalido" } };
  }
  const entregaId = (req.entregaId || String(evento["id"] ?? "")).slice(0, 100);
  if (!entregaId) return { status: 400, corpo: { erro: "sem_id" } };
  const tipo = String(evento["type"] ?? "");
  const pedidoYd = (evento["data"]?.["order"] ?? null) as PedidoYouDraw | null;

  // Acha o pedido da loja: primeiro pela nossa referência, depois pelo id da YouDraw.
  let pedido: Linha | null = null;
  if (pedidoYd) {
    const ref = pedidoYd.external_reference;
    const porRef =
      typeof ref === "string" &&
      ref.startsWith(REFERENCIA_LOJA) &&
      /^[0-9a-f-]{36}$/i.test(ref.slice(REFERENCIA_LOJA.length));
    const q = admin.from("loja_pedidos").select("id, status, youdraw_status, youdraw_pedido_id");
    const { data, error } = await (
      porRef
        ? q.eq("id", ref!.slice(REFERENCIA_LOJA.length))
        : q.eq("youdraw_pedido_id", String(pedidoYd.id))
    ).maybeSingle();
    if (error) throw error;
    pedido = (data as Linha | null) ?? null;
  }

  // Idempotência: a mesma entrega só é processada uma vez.
  const { error: eEv } = await admin
    .from("youdraw_eventos")
    .insert({ entrega_id: entregaId, tipo, pedido_id: pedido?.["id"] ?? null, payload: evento });
  if (eEv) {
    if ((eEv as Linha)["code"] === "23505")
      return { status: 200, corpo: { ok: true, duplicado: true } };
    throw eEv;
  }
  if (!pedido || !pedidoYd) return { status: 200, corpo: { ok: true, ignorado: true } };

  try {
    const novo = pedidoYd.status ?? null;
    const atual = pedido["youdraw_status"] as string | null;
    const avanca = !novo || !atual || (ETAPA[novo] ?? 0) >= (ETAPA[atual] ?? 0);
    type Envio = NonNullable<PedidoYouDraw["shipments"]>[number];
    const envio: Envio | null =
      (evento["data"]?.["tracking"] as Envio | undefined) ??
      (pedidoYd.shipments ?? []).find((s) => s.tracking_code) ??
      null;

    const mudancas: Linha = {};
    if (!pedido["youdraw_pedido_id"]) mudancas["youdraw_pedido_id"] = String(pedidoYd.id);
    if (pedidoYd.public_code) mudancas["youdraw_codigo"] = pedidoYd.public_code;
    if (avanca && novo) mudancas["youdraw_status"] = novo;
    if (envio?.tracking_code) {
      mudancas["rastreio_codigo"] = envio.tracking_code;
      // Só link https vira botão no painel (nunca "javascript:" ou outro esquema).
      mudancas["rastreio_url"] = typeof envio.tracking_url === "string" && /^https:\/\//i.test(envio.tracking_url) ? envio.tracking_url : null;
      mudancas["rastreio_transportadora"] = envio.carrier ?? null;
    }
    if (Object.keys(mudancas).length > 0) {
      const { error } = await admin.from("loja_pedidos").update(mudancas).eq("id", pedido["id"]);
      if (error) throw error;
    }
    // Entregue na casa do cliente = pedido da loja entregue.
    if (avanca && novo === "delivered" && pedido["status"] === "pago") {
      const { error } = await admin
        .from("loja_pedidos")
        .update({ status: "entregue" })
        .eq("id", pedido["id"])
        .eq("status", "pago");
      if (error) throw error;
    }
    return { status: 200, corpo: { ok: true } };
  } catch (e) {
    // Desfaz o registro da entrega para a YouDraw tentar de novo.
    await admin.from("youdraw_eventos").delete().eq("entrega_id", entregaId);
    throw e;
  }
}
