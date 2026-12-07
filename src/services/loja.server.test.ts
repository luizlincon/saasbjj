import { describe, expect, it, vi } from "vitest";
import { memSupabase, type Tabelas } from "@/test/mem-supabase";
import { PedidoInvalido } from "@/lib/loja";
import { consultarPedido, criarPedido, ehReferenciaLoja, listarVitrine, ofertasLigadas, tratarEventoLoja, type AsaasLoja } from "./loja.server";

const CPF = "529.982.247-25";
const comprador = { nome: "Maria Souza", cpf: CPF, telefone: "(61) 98888-7777", email: "m@x.com" };

const produto = (o: Record<string, unknown> = {}) => ({ id: "p1", nome: "Camiseta", preco: 80, ativo: true, esgotado: false, tamanhos: ["M", "G"], tamanhos_esgotados: ["G"], ...o });
const mem = (bd: Tabelas) => memSupabase(bd).cliente as never;

function asaasFalso(falha?: "pagamento") {
  const f = {
    getOrCreateCustomer: vi.fn(async () => ({ id: "cus_1" })),
    createPayment: vi.fn(async (d: { value: number }) => {
      if (falha === "pagamento") throw new Error("Asaas fora do ar");
      return { id: "pay_ABCD1234", pixQrCode: "QR", pixCopyPaste: "00020126", invoiceUrl: "https://x/f", value: d.value };
    }),
    deletePayment: vi.fn(async () => ({})),
  };
  return f as typeof f & AsaasLoja;
}

describe("criarPedido", () => {
  it("cobra o preço do catálogo (não o do navegador), cria o PIX com a referência loja:<id> e grava os itens", async () => {
    const bd: Tabelas = { loja_produtos: [produto()], loja_pedidos: [], loja_pedido_itens: [] };
    const asaas = asaasFalso();
    const r = await criarPedido({ admin: mem(bd), asaas, hoje: "2026-11-12" }, comprador, [{ produtoId: "p1", tamanho: "M", quantidade: 2 }]);
    expect(r.total).toBe(160);
    expect(r.paymentId).toBe("pay_ABCD1234");
    const chamada = asaas.createPayment.mock.calls[0]![0] as Record<string, unknown>;
    expect(chamada).toMatchObject({ billingType: "PIX", value: 160, dueDate: "2026-11-12", customer: "cus_1" });
    expect(chamada["externalReference"]).toBe(`loja:${r.pedidoId}`);
    expect(bd["loja_pedidos"]![0]).toMatchObject({ nome: "Maria Souza", cpf: "52998224725", telefone: "5561988887777", total: 160, asaas_payment_id: "pay_ABCD1234" });
    expect(bd["loja_pedido_itens"]).toHaveLength(1);
    expect(bd["loja_pedido_itens"]![0]).toMatchObject({ nome: "Camiseta", tamanho: "M", quantidade: 2, preco_unitario: 80 });
  });

  it("recusa CPF inválido, telefone ruim, tamanho esgotado e pedido abaixo de R$ 5, sem tocar no Asaas", async () => {
    const asaas = asaasFalso();
    const bd: Tabelas = { loja_produtos: [produto(), produto({ id: "p2", preco: 4, tamanhos: [] })], loja_pedidos: [], loja_pedido_itens: [] };
    const tenta = (c: Partial<typeof comprador>, itens: Array<{ produtoId: string; tamanho: string | null; quantidade: number }>) => criarPedido({ admin: mem(bd), asaas, hoje: "2026-11-12" }, { ...comprador, ...c }, itens);
    await expect(tenta({ cpf: "111.111.111-11" }, [{ produtoId: "p1", tamanho: "M", quantidade: 1 }])).rejects.toThrow(/CPF/);
    await expect(tenta({ telefone: "123" }, [{ produtoId: "p1", tamanho: "M", quantidade: 1 }])).rejects.toThrow(/WhatsApp/);
    await expect(tenta({}, [{ produtoId: "p1", tamanho: "G", quantidade: 1 }])).rejects.toThrow(/esgotado/);
    await expect(tenta({}, [{ produtoId: "p2", tamanho: null, quantidade: 1 }])).rejects.toThrow(PedidoInvalido);
    expect(asaas.getOrCreateCustomer).not.toHaveBeenCalled();
    expect(bd["loja_pedidos"]).toHaveLength(0);
  });

  it("se o Asaas falha, o pedido não fica gravado", async () => {
    const bd: Tabelas = { loja_produtos: [produto()], loja_pedidos: [], loja_pedido_itens: [] };
    await expect(criarPedido({ admin: mem(bd), asaas: asaasFalso("pagamento"), hoje: "2026-11-12" }, comprador, [{ produtoId: "p1", tamanho: "M", quantidade: 1 }])).rejects.toThrow(/Asaas/);
    expect(bd["loja_pedidos"]).toHaveLength(0);
  });
});

describe("chave geral das ofertas", () => {
  const emOferta = () => produto({ preco: 68.9, preco_original: 114.9, tamanhos: ["M"], tamanhos_esgotados: [] });
  const pedir = async (bd: Tabelas) => {
    const asaas = asaasFalso();
    const r = await criarPedido({ admin: mem(bd), asaas, hoje: "2026-12-07" }, comprador, [{ produtoId: "p1", tamanho: "M", quantidade: 2 }]);
    return { r, asaas, bd };
  };
  it("sem a tabela ou sem linha, conta como LIGADAS (a loja não muda)", async () => {
    expect(await ofertasLigadas(mem({}))).toBe(true);
    expect(await ofertasLigadas(mem({ loja_config: [] }))).toBe(true);
    expect(await ofertasLigadas(mem({ loja_config: [{ id: true, ofertas_ativas: false }] }))).toBe(false);
  });
  it("ligadas: cobra o preço promocional", async () => {
    const { r, bd } = await pedir({ loja_produtos: [emOferta()], loja_config: [{ id: true, ofertas_ativas: true }], loja_pedidos: [], loja_pedido_itens: [] });
    expect(r.total).toBe(137.8);
    expect(bd["loja_pedido_itens"]![0]).toMatchObject({ preco_unitario: 68.9 });
  });
  it("desligadas: cobra o valor original, o mesmo que a vitrine mostra", async () => {
    const bd: Tabelas = { loja_produtos: [{ ...emOferta(), slug: "a", ordem: 0 }], loja_config: [{ id: true, ofertas_ativas: false }], loja_pedidos: [], loja_pedido_itens: [], loja_imagens: [] };
    const vitrine = await listarVitrine(mem(bd));
    expect(vitrine[0]).toMatchObject({ preco: 114.9, precoOriginal: null });
    const { r, asaas } = await pedir(bd);
    expect(r.total).toBe(229.8);
    expect(asaas.createPayment.mock.calls[0]![0]).toMatchObject({ value: 229.8 });
    expect(bd["loja_pedido_itens"]![0]).toMatchObject({ preco_unitario: 114.9 });
  });
  it("produto sem original não muda com a chave desligada", async () => {
    const { r } = await pedir({ loja_produtos: [produto({ tamanhos: ["M"], tamanhos_esgotados: [] })], loja_config: [{ id: true, ofertas_ativas: false }], loja_pedidos: [], loja_pedido_itens: [] });
    expect(r.total).toBe(160);
  });
});

describe("webhook da loja", () => {
  const pedido = (status: string) => ({ id: "ped-1", status, asaas_payment_id: "pay_ABCD1234" });
  const pagamento = { id: "pay_ABCD1234", externalReference: "loja:ped-1" };

  it("reconhece só referências da loja", () => {
    expect(ehReferenciaLoja("loja:abc")).toBe(true);
    expect(ehReferenciaLoja("consorcio:abc")).toBe(false);
    expect(ehReferenciaLoja(undefined)).toBe(false);
  });

  it("pagamento confirma o pedido; evento repetido não desfaz uma entrega", async () => {
    const bd: Tabelas = { loja_pedidos: [pedido("aguardando_pagamento")] };
    expect(await tratarEventoLoja(mem(bd), "PAYMENT_RECEIVED", pagamento)).toBe(true);
    expect(bd["loja_pedidos"]![0]!["status"]).toBe("pago");
    bd["loja_pedidos"]![0]!["status"] = "entregue";
    await tratarEventoLoja(mem(bd), "PAYMENT_CONFIRMED", pagamento);
    expect(bd["loja_pedidos"]![0]!["status"]).toBe("entregue");
  });

  it("pagamento apagado cancela só o que ainda aguardava", async () => {
    const bd: Tabelas = { loja_pedidos: [pedido("pago")] };
    await tratarEventoLoja(mem(bd), "PAYMENT_DELETED", pagamento);
    expect(bd["loja_pedidos"]![0]!["status"]).toBe("pago");
    bd["loja_pedidos"]![0]!["status"] = "aguardando_pagamento";
    await tratarEventoLoja(mem(bd), "PAYMENT_DELETED", pagamento);
    expect(bd["loja_pedidos"]![0]!["status"]).toBe("cancelado");
  });

  it("cobrança que não é da loja segue o caminho de sempre (devolve false)", async () => {
    expect(await tratarEventoLoja(mem({ loja_pedidos: [] }), "PAYMENT_RECEIVED", { id: "pay_x", externalReference: "charge-uuid" })).toBe(false);
  });
});

describe("aviso ao dono quando o pedido é pago", () => {
  const pagamento = { id: "pay_ABCD1234", externalReference: "loja:ped-1" };
  const dados = (o: Record<string, unknown> = {}): Tabelas => ({
    loja_pedidos: [{ id: "ped-1", status: "aguardando_pagamento", nome: "Luis Eduardo", total: 99.9, frete: 10, entrega: "retirada", endereco: null, youdraw_pedido_id: null, youdraw_codigo: null, youdraw_custo: null, youdraw_erro: null, ...o }],
    loja_pedido_itens: [{ pedido_id: "ped-1", nome: "Camiseta XY", tamanho: "M", quantidade: 1, preco_unitario: 89.9 }],
  });

  it("avisa uma vez, com o nome, o item e o valor; webhook repetido não avisa de novo", async () => {
    const avisar = vi.fn(async () => {});
    const bd = dados();
    await tratarEventoLoja(mem(bd), "PAYMENT_RECEIVED", pagamento, null, avisar);
    expect(avisar).toHaveBeenCalledTimes(1);
    const [texto, chave] = avisar.mock.calls[0] as unknown as [string, string];
    expect(texto).toContain("Luis Eduardo comprou:");
    expect(texto).toContain("Camiseta XY (M)");
    expect(texto).toContain("R$ 99,90");
    expect(chave).toBe("loja-pago-ped-1");
    await tratarEventoLoja(mem(bd), "PAYMENT_CONFIRMED", pagamento, null, avisar); // o Asaas manda RECEIVED e CONFIRMED
    expect(avisar).toHaveBeenCalledTimes(1);
  });

  it("entrega em casa: a mensagem já diz o que a YouDraw respondeu (aqui, sem chave: pedido não criado)", async () => {
    const avisar = vi.fn(async () => {});
    await tratarEventoLoja(mem(dados({ entrega: "domicilio", endereco: { cidade: "Brasília", uf: "DF" } })), "PAYMENT_RECEIVED", pagamento, null, avisar);
    const texto = (avisar.mock.calls[0] as unknown as [string])[0];
    expect(texto).toContain("Entrega em casa (Brasília/DF)");
    expect(texto).toContain("*não foi criado* na YouDraw");
  });

  it("falha ao avisar nunca derruba o webhook nem desfaz o pagamento", async () => {
    const avisar = vi.fn(async () => {
      throw new Error("WhatsApp fora do ar");
    });
    const bd = dados();
    await expect(tratarEventoLoja(mem(bd), "PAYMENT_RECEIVED", pagamento, null, avisar)).resolves.toBe(true);
    expect(bd["loja_pedidos"]![0]!["status"]).toBe("pago");
  });

  it("pedido que não era da loja ou que já estava pago não avisa", async () => {
    const avisar = vi.fn(async () => {});
    await tratarEventoLoja(mem(dados()), "PAYMENT_RECEIVED", { id: "pay_x", externalReference: "charge-1" }, null, avisar);
    await tratarEventoLoja(mem(dados({ status: "pago" })), "PAYMENT_RECEIVED", pagamento, null, avisar);
    expect(avisar).not.toHaveBeenCalled();
  });
});

describe("consultarPedido", () => {
  it("devolve só o status, o código e o tipo de entrega; id inválido ou desconhecido não revela nada", async () => {
    const bd: Tabelas = { loja_pedidos: [{ id: "a1b2c3d4-0000-4000-8000-000000000000", status: "pago", asaas_payment_id: "pay_ABCD1234" }] };
    expect(await consultarPedido(mem(bd), "pay_ABCD1234")).toEqual({ status: "pago", codigo: "A1B2C3D4", entrega: "retirada" });
    expect(await consultarPedido(mem(bd), "pay_ZZZZ9999")).toEqual({ status: "desconhecido", codigo: null, entrega: null });
    expect(await consultarPedido(mem(bd), "' or 1=1 --")).toEqual({ status: "desconhecido", codigo: null, entrega: null });
  });
});
