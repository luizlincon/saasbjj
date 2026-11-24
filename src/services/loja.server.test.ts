import { describe, expect, it, vi } from "vitest";
import { memSupabase, type Tabelas } from "@/test/mem-supabase";
import { PedidoInvalido } from "@/lib/loja";
import { consultarPedido, criarPedido, ehReferenciaLoja, tratarEventoLoja, type AsaasLoja } from "./loja.server";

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

describe("consultarPedido", () => {
  it("devolve só o status, o código e o tipo de entrega; id inválido ou desconhecido não revela nada", async () => {
    const bd: Tabelas = { loja_pedidos: [{ id: "a1b2c3d4-0000-4000-8000-000000000000", status: "pago", asaas_payment_id: "pay_ABCD1234" }] };
    expect(await consultarPedido(mem(bd), "pay_ABCD1234")).toEqual({ status: "pago", codigo: "A1B2C3D4", entrega: "retirada" });
    expect(await consultarPedido(mem(bd), "pay_ZZZZ9999")).toEqual({ status: "desconhecido", codigo: null, entrega: null });
    expect(await consultarPedido(mem(bd), "' or 1=1 --")).toEqual({ status: "desconhecido", codigo: null, entrega: null });
  });
});
