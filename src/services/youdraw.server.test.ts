import { createHmac } from "node:crypto";
import { describe, expect, it, vi } from "vitest";
import { memSupabase, type Tabelas } from "@/test/mem-supabase";
import { PedidoInvalido } from "@/lib/loja";
import { itensParaYouDraw, lerSkus, skuDoTamanho, validarEndereco } from "@/lib/youdraw";
import { criarPedido, tratarEventoLoja, type AsaasLoja } from "./loja.server";
import {
  assinaturaValida,
  enviarPedidoParaYouDraw,
  ErroYouDraw,
  receberAvisoYouDraw,
  type YouDrawApi,
} from "./youdraw.server";

const mem = (bd: Tabelas) =>
  memSupabase(bd, { unico: { youdraw_eventos: [["entrega_id"]] } }).cliente as never;
const CPF = "529.982.247-25";
const comprador = { nome: "Maria Souza", cpf: CPF, telefone: "(61) 98888-7777", email: "m@x.com" };
const endereco = {
  cep: "73330-075",
  rua: "Quadra 75",
  numero: "10",
  complemento: "",
  bairro: "Setor Tradicional",
  cidade: "Brasília",
  uf: "df",
};
const PEDIDO = "a1b2c3d4-0000-4000-8000-000000000001";

const camiseta = (o: Record<string, unknown> = {}) => ({
  id: "p1",
  nome: "Camiseta Arte Suave",
  preco: 89.9,
  ativo: true,
  esgotado: false,
  tamanhos: ["M", "G"],
  tamanhos_esgotados: [],
  youdraw_skus: { M: "SKU-PRETA-M", G: "SKU-PRETA-G" },
  ...o,
});
const kimono = {
  id: "p2",
  nome: "Kimono",
  preco: 400,
  ativo: true,
  esgotado: false,
  tamanhos: ["A2"],
  tamanhos_esgotados: [],
  youdraw_skus: {},
};

function asaasFalso() {
  const f = {
    getOrCreateCustomer: vi.fn(async () => ({ id: "cus_1" })),
    createPayment: vi.fn(async () => ({
      id: "pay_ABCD1234",
      pixQrCode: "QR",
      pixCopyPaste: "000201",
      invoiceUrl: null,
    })),
    deletePayment: vi.fn(async () => ({})),
  };
  return f as typeof f & AsaasLoja;
}

function youdrawFalso(o: Partial<YouDrawApi> = {}) {
  const f = {
    cotarFrete: vi.fn(async () => ({ valorCentavos: 2590, prazoDias: 7 })),
    criarPedido: vi.fn(async () => ({
      id: "yd_1",
      public_code: "YD-ABC23",
      status: "pending_payment",
      amounts: { total_cents: 5434 },
    })),
    consultarPedido: vi.fn(),
    listarProdutos: vi.fn(async () => []),
    ...o,
  };
  return f as typeof f & YouDrawApi;
}

describe("regras puras da YouDraw", () => {
  it("lê o mapa de SKUs ignorando lixo e acha o SKU do tamanho", () => {
    const s = lerSkus({ M: " SKU-M ", G: 3, P: "" });
    expect(s).toEqual({ M: "SKU-M" });
    expect(skuDoTamanho(s, "M")).toBe("SKU-M");
    expect(skuDoTamanho(s, "G")).toBeNull();
    expect(lerSkus(["x"])).toEqual({});
  });

  it("valida e normaliza o endereço", () => {
    expect(validarEndereco(endereco)).toEqual({
      cep: "73330075",
      rua: "Quadra 75",
      numero: "10",
      complemento: null,
      bairro: "Setor Tradicional",
      cidade: "Brasília",
      uf: "DF",
    });
    expect(() => validarEndereco({ ...endereco, cep: "123" })).toThrow(/CEP/);
    expect(() => validarEndereco({ ...endereco, uf: "XX" })).toThrow(/UF/);
    expect(() => validarEndereco({ ...endereco, numero: " " })).toThrow(/número/);
  });

  it("junta o mesmo SKU numa linha só", () => {
    expect(
      itensParaYouDraw([
        { sku: "A", quantidade: 1 },
        { sku: "B", quantidade: 2 },
        { sku: "A", quantidade: 3 },
      ]),
    ).toEqual([
      { sku: "A", quantity: 4 },
      { sku: "B", quantity: 2 },
    ]);
  });
});

describe("criarPedido com entrega em casa", () => {
  it("recota o frete no servidor, soma no PIX e grava endereço e SKU de cada item", async () => {
    const bd: Tabelas = { loja_produtos: [camiseta()], loja_pedidos: [], loja_pedido_itens: [] };
    const asaas = asaasFalso();
    const yd = youdrawFalso();
    const r = await criarPedido(
      { admin: mem(bd), asaas, hoje: "2026-11-23", youdraw: yd },
      comprador,
      [{ produtoId: "p1", tamanho: "M", quantidade: 2 }],
      endereco,
    );
    expect(yd.cotarFrete).toHaveBeenCalledWith("73330075", [{ sku: "SKU-PRETA-M", quantity: 2 }]);
    expect(r).toMatchObject({ entrega: "domicilio", frete: 25.9, prazoDias: 7, total: 205.7 });
    expect((asaas.createPayment.mock.calls[0] as unknown[])[0]).toMatchObject({ value: 205.7 });
    expect(bd["loja_pedidos"]![0]).toMatchObject({
      entrega: "domicilio",
      frete: 25.9,
      total: 205.7,
      endereco: { cep: "73330075", uf: "DF" },
    });
    expect(bd["loja_pedido_itens"]![0]).toMatchObject({
      youdraw_sku: "SKU-PRETA-M",
      quantidade: 2,
    });
  });

  it("carrinho só com produto da academia continua retirada, sem frete e sem falar com a YouDraw", async () => {
    const bd: Tabelas = { loja_produtos: [kimono], loja_pedidos: [], loja_pedido_itens: [] };
    const yd = youdrawFalso();
    const r = await criarPedido(
      { admin: mem(bd), asaas: asaasFalso(), hoje: "2026-11-23", youdraw: yd },
      comprador,
      [{ produtoId: "p2", tamanho: "A2", quantidade: 1 }],
    );
    expect(r).toMatchObject({ entrega: "retirada", frete: 0, total: 400 });
    expect(yd.cotarFrete).not.toHaveBeenCalled();
  });

  it("exige endereço, recusa tamanho sem SKU e CEP não atendido, sem criar pedido nem PIX", async () => {
    const bd: Tabelas = {
      loja_produtos: [camiseta({ youdraw_skus: { M: "SKU-PRETA-M" } })],
      loja_pedidos: [],
      loja_pedido_itens: [],
    };
    const asaas = asaasFalso();
    const tenta = (yd: YouDrawApi | null, tamanho: string, end: typeof endereco | null) =>
      criarPedido(
        { admin: mem(bd), asaas, hoje: "2026-11-23", youdraw: yd },
        comprador,
        [{ produtoId: "p1", tamanho, quantidade: 1 }],
        end,
      );
    await expect(tenta(youdrawFalso(), "M", null)).rejects.toThrow(/CEP/);
    await expect(tenta(youdrawFalso(), "G", endereco)).rejects.toThrow(/indisponível/);
    await expect(tenta(null, "M", endereco)).rejects.toThrow(/entrega em casa está indisponível/);
    const semCep = youdrawFalso({
      cotarFrete: vi.fn(async () =>
        Promise.reject(new ErroYouDraw(422, "unsupported_postal_code", "CEP não atendido.")),
      ),
    });
    await expect(tenta(semCep, "M", endereco)).rejects.toThrow(PedidoInvalido);
    await expect(tenta(semCep, "M", endereco)).rejects.toThrow(/não entregamos/);
    expect(asaas.createPayment).not.toHaveBeenCalled();
    expect(bd["loja_pedidos"]).toHaveLength(0);
  });
});

const pedidoPago = (o: Record<string, unknown> = {}) => ({
  id: PEDIDO,
  nome: "Maria Souza",
  cpf: "52998224725",
  telefone: "5561988887777",
  status: "pago",
  entrega: "domicilio",
  endereco: validarEndereco(endereco),
  youdraw_chave: "11111111-2222-4333-8444-555555555555",
  youdraw_pedido_id: null,
  youdraw_status: null,
  ...o,
});
const itensDoPedido = [
  { pedido_id: PEDIDO, youdraw_sku: "SKU-PRETA-M", quantidade: 2 },
  { pedido_id: PEDIDO, youdraw_sku: null, quantidade: 1 },
];

describe("envio do pedido pago para a YouDraw", () => {
  it("o PIX confirmado manda o pedido para a YouDraw com a chave fixa, sem e-mail do cliente", async () => {
    const bd: Tabelas = {
      loja_pedidos: [pedidoPago({ status: "aguardando_pagamento" })],
      loja_pedido_itens: itensDoPedido,
    };
    const yd = youdrawFalso();
    await tratarEventoLoja(
      mem(bd),
      "PAYMENT_RECEIVED",
      { id: "pay_ABCD1234", externalReference: `loja:${PEDIDO}` },
      yd,
    );
    expect(yd.criarPedido).toHaveBeenCalledTimes(1);
    const [corpo, chave] = vi.mocked(yd.criarPedido).mock.calls[0] as unknown as [
      Record<string, any>,
      string,
    ];
    expect(chave).toBe("11111111-2222-4333-8444-555555555555");
    expect(corpo).toMatchObject({
      external_reference: `loja:${PEDIDO}`,
      items: [{ sku: "SKU-PRETA-M", quantity: 2 }],
    });
    expect(corpo["customer"]).toMatchObject({
      document: "52998224725",
      email: null,
      phone: "+5561988887777",
      address: { postal_code: "73330075", state: "DF" },
    });
    expect(bd["loja_pedidos"]![0]).toMatchObject({
      status: "pago",
      youdraw_pedido_id: "yd_1",
      youdraw_codigo: "YD-ABC23",
      youdraw_status: "pending_payment",
      youdraw_custo: 54.34,
      youdraw_erro: null,
    });

    // Evento repetido do Asaas: o pedido já saiu de "aguardando", nada é reenviado.
    await tratarEventoLoja(
      mem(bd),
      "PAYMENT_CONFIRMED",
      { id: "pay_ABCD1234", externalReference: `loja:${PEDIDO}` },
      yd,
    );
    expect(yd.criarPedido).toHaveBeenCalledTimes(1);
  });

  it("falha da YouDraw não derruba o webhook: fica o erro para reenviar", async () => {
    const bd: Tabelas = {
      loja_pedidos: [pedidoPago({ status: "aguardando_pagamento" })],
      loja_pedido_itens: itensDoPedido,
    };
    const yd = youdrawFalso({
      criarPedido: vi.fn(async () =>
        Promise.reject(new ErroYouDraw(503, "api_unavailable", "Fora do ar")),
      ),
    });
    await expect(
      tratarEventoLoja(
        mem(bd),
        "PAYMENT_RECEIVED",
        { id: "pay_ABCD1234", externalReference: `loja:${PEDIDO}` },
        yd,
      ),
    ).resolves.toBe(true);
    expect(bd["loja_pedidos"]![0]).toMatchObject({
      status: "pago",
      youdraw_pedido_id: null,
      youdraw_erro: "api_unavailable: Fora do ar",
    });
  });

  it("não envia pedido de retirada, nem não pago, nem já enviado", async () => {
    const yd = youdrawFalso();
    expect(
      await enviarPedidoParaYouDraw(
        mem({
          loja_pedidos: [pedidoPago({ entrega: "retirada" })],
          loja_pedido_itens: itensDoPedido,
        }),
        yd,
        PEDIDO,
      ),
    ).toMatchObject({ ok: false });
    expect(
      await enviarPedidoParaYouDraw(
        mem({
          loja_pedidos: [pedidoPago({ status: "aguardando_pagamento" })],
          loja_pedido_itens: itensDoPedido,
        }),
        yd,
        PEDIDO,
      ),
    ).toMatchObject({ ok: false });
    expect(
      await enviarPedidoParaYouDraw(
        mem({
          loja_pedidos: [pedidoPago({ youdraw_pedido_id: "yd_9" })],
          loja_pedido_itens: itensDoPedido,
        }),
        yd,
        PEDIDO,
      ),
    ).toMatchObject({ ok: true, youdrawId: "yd_9" });
    expect(yd.criarPedido).not.toHaveBeenCalled();
  });
});

describe("avisos da YouDraw (webhook)", () => {
  const SEGREDO = "whsec_teste";
  const agora = new Date("2026-11-23T15:00:00Z");
  const ts = String(Math.floor(agora.getTime() / 1000));
  const assinar = (corpo: string, t = ts) =>
    "v1=" + createHmac("sha256", SEGREDO).update(`${t}.${corpo}`).digest("hex");
  const aviso = (tipo: string, status: string, extra: Record<string, unknown> = {}) =>
    JSON.stringify({
      id: "ev",
      type: tipo,
      data: {
        object: "order",
        order: {
          id: "yd_1",
          public_code: "YD-ABC23",
          external_reference: `loja:${PEDIDO}`,
          status,
          shipments: [],
          ...extra,
        },
      },
    });
  const receber = (bd: Tabelas, corpo: string, entregaId = "d1", assinatura = assinar(corpo)) =>
    receberAvisoYouDraw(
      mem(bd),
      { corpoBruto: corpo, entregaId, timestamp: ts, assinatura },
      SEGREDO,
      agora,
    );

  it("confere a assinatura e o horário", () => {
    const corpo = '{"a":1}';
    const agoraSeg = Math.floor(agora.getTime() / 1000);
    expect(
      assinaturaValida({
        corpoBruto: corpo,
        segredo: SEGREDO,
        timestamp: ts,
        assinatura: assinar(corpo),
        agoraSeg,
      }),
    ).toBe(true);
    expect(
      assinaturaValida({
        corpoBruto: corpo + " ",
        segredo: SEGREDO,
        timestamp: ts,
        assinatura: assinar(corpo),
        agoraSeg,
      }),
    ).toBe(false);
    expect(
      assinaturaValida({
        corpoBruto: corpo,
        segredo: SEGREDO,
        timestamp: ts,
        assinatura: assinar(corpo),
        agoraSeg: agoraSeg + 301,
      }),
    ).toBe(false);
  });

  it("sem segredo fica fechado; assinatura errada é recusada", async () => {
    const bd: Tabelas = { loja_pedidos: [pedidoPago()], youdraw_eventos: [] };
    const corpo = aviso("order.status_changed", "paid");
    expect(
      (
        await receberAvisoYouDraw(
          mem(bd),
          { corpoBruto: corpo, entregaId: "d1", timestamp: ts, assinatura: assinar(corpo) },
          undefined,
          agora,
        )
      ).status,
    ).toBe(503);
    expect((await receber(bd, corpo, "d1", "v1=00")).status).toBe(401);
    expect(bd["youdraw_eventos"]).toHaveLength(0);
  });

  it("grava rastreio, marca entregue e nunca volta o status por aviso atrasado", async () => {
    const bd: Tabelas = {
      loja_pedidos: [pedidoPago({ youdraw_pedido_id: "yd_1", youdraw_status: "paid" })],
      youdraw_eventos: [],
    };
    const envio = {
      tracking_code: "880123",
      carrier: "J&T Express",
      tracking_url: "https://rastreio/880123",
    };
    expect(
      (await receber(bd, aviso("order.tracking_updated", "shipped", { shipments: [envio] }), "d1"))
        .status,
    ).toBe(200);
    expect(bd["loja_pedidos"]![0]).toMatchObject({
      youdraw_status: "shipped",
      rastreio_codigo: "880123",
      rastreio_transportadora: "J&T Express",
      rastreio_url: "https://rastreio/880123",
      status: "pago",
    });

    await receber(bd, aviso("order.status_changed", "delivered"), "d2");
    expect(bd["loja_pedidos"]![0]).toMatchObject({
      youdraw_status: "delivered",
      status: "entregue",
    });

    await receber(bd, aviso("order.status_changed", "in_production"), "d3");
    expect(bd["loja_pedidos"]![0]!["youdraw_status"]).toBe("delivered");
  });

  it("a mesma entrega só é processada uma vez", async () => {
    const bd: Tabelas = {
      loja_pedidos: [pedidoPago({ youdraw_pedido_id: "yd_1" })],
      youdraw_eventos: [{ entrega_id: "d1", tipo: "x", payload: {} }],
    };
    const r = await receber(bd, aviso("order.status_changed", "shipped"), "d1");
    expect(r.corpo).toMatchObject({ duplicado: true });
  });
});
