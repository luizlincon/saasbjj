import { describe, expect, it, vi } from "vitest";
import { fakeSupabase } from "@/test/fake-supabase";
import { cancelarLista, definirAtiva, fecharLista, ListaInvalida, salvarLista, tratarEventoLista } from "./compra-coletiva.server";

const dados = { titulo: "Rashguard", descricao: null, preco: 150, tamanhos: ["P", "M"], modelos: [], imagemUrl: null, minimo: 10, dataLimite: "2026-12-30" };

describe("tratarEventoLista", () => {
  it("ignora pagamento que não é da lista", async () => {
    const fake = fakeSupabase({});
    expect(await tratarEventoLista(fake.cliente, "PAYMENT_RECEIVED", { externalReference: "loja:1" })).toBe(false);
    expect(await tratarEventoLista(fake.cliente, "PAYMENT_RECEIVED", null)).toBe(false);
    expect(fake.chamadas).toHaveLength(0);
  });
  it("pagamento recebido marca como pago só o que está aguardando", async () => {
    const fake = fakeSupabase({ compras_coletivas_pedidos: { data: [{ id: "p1" }] } });
    expect(await tratarEventoLista(fake.cliente, "PAYMENT_RECEIVED", { externalReference: "lista:p1" })).toBe(true);
    const eqs = fake.chamadas.filter((c) => c.metodo === "eq").map((c) => c.args);
    expect(eqs).toContainEqual(["id", "p1"]);
    expect(eqs).toContainEqual(["status", "aguardando_pagamento"]);
    const up = fake.chamadas.find((c) => c.metodo === "update")!.args[0] as Record<string, unknown>;
    expect(up["status"]).toBe("pago");
    expect(up["pago_em"]).toBeTruthy();
  });
  it("evento repetido (nada atualizado) não muda a posição nem derruba", async () => {
    const erro = vi.spyOn(console, "error").mockImplementation(() => {});
    const fake = fakeSupabase({ compras_coletivas_pedidos: { data: [] } });
    expect(await tratarEventoLista(fake.cliente, "PAYMENT_CONFIRMED", { externalReference: "lista:p1" })).toBe(true);
    erro.mockRestore();
  });
  it("estorno de quem estava na fila vira reembolsado; PIX apagado vira cancelado", async () => {
    const fake = fakeSupabase({ compras_coletivas_pedidos: { data: [] } });
    await tratarEventoLista(fake.cliente, "PAYMENT_REFUNDED", { externalReference: "lista:p1" });
    const status = fake.chamadas.filter((c) => c.metodo === "update").map((c) => (c.args[0] as { status: string }).status);
    expect(status).toEqual(["cancelado", "reembolsado"]);
    const fake2 = fakeSupabase({ compras_coletivas_pedidos: { data: [] } });
    await tratarEventoLista(fake2.cliente, "PAYMENT_DELETED", { externalReference: "lista:p1" });
    expect(fake2.chamadas.filter((c) => c.metodo === "update")).toHaveLength(1);
  });
});

describe("salvarLista", () => {
  it("lista nova entra com o criador", async () => {
    const fake = fakeSupabase({ compras_coletivas: { data: { id: "L1" } } });
    expect(await salvarLista(fake.cliente, "u1", null, dados)).toBe("L1");
    expect((fake.chamadas.find((c) => c.metodo === "insert")!.args[0] as Record<string, unknown>)["created_by"]).toBe("u1");
  });
  it("com pagos, mudar preço ou tamanhos é recusado; mudar só a data passa", async () => {
    const atual = { data: { preco: 150, tamanhos: ["P", "M"], status: "aberta" } };
    const recusa = fakeSupabase({ compras_coletivas: atual, compras_coletivas_pedidos: { data: [{ id: "p1", status: "pago" }] } });
    await expect(salvarLista(recusa.cliente, "u1", "L1", { ...dados, preco: 99 })).rejects.toBeInstanceOf(ListaInvalida);
    const ok = fakeSupabase({ compras_coletivas: atual, compras_coletivas_pedidos: { data: [{ id: "p1", status: "pago" }] } });
    await expect(salvarLista(ok.cliente, "u1", "L1", { ...dados, dataLimite: "2027-01-15" })).resolves.toBe("L1");
  });
  it("com modelos, o preço guardado é o menor e mudar modelos com pedidos é recusado", async () => {
    const modelos = [{ nome: "Manga Longa", preco: 129.9 }, { nome: "Manga Curta", preco: 119.9 }];
    const fake = fakeSupabase({ compras_coletivas: { data: { id: "L1" } } });
    await salvarLista(fake.cliente, "u1", null, { ...dados, modelos });
    expect(fake.chamadas.find((c) => c.metodo === "insert")!.args[0]).toMatchObject({ preco: 119.9, modelos });
    const atual = { data: { preco: 119.9, tamanhos: ["P", "M"], modelos, status: "aberta" } };
    const recusa = fakeSupabase({ compras_coletivas: atual, compras_coletivas_pedidos: { data: [{ id: "p1", status: "pago" }] } });
    await expect(salvarLista(recusa.cliente, "u1", "L1", { ...dados, modelos: [{ nome: "Manga Longa", preco: 139.9 }, modelos[1]!] })).rejects.toBeInstanceOf(ListaInvalida);
    const ok = fakeSupabase({ compras_coletivas: atual, compras_coletivas_pedidos: { data: [{ id: "p1", status: "pago" }] } });
    await expect(salvarLista(ok.cliente, "u1", "L1", { ...dados, modelos, dataLimite: "2027-01-15" })).resolves.toBe("L1");
  });
  it("só PIX pendente (ninguém pagou): mudar modelos descarta o PIX e salva", async () => {
    const apaga = { deletePayment: vi.fn(async () => ({})) };
    const atual = { data: { preco: 150, tamanhos: ["P", "M"], modelos: [], status: "aberta" } };
    const pend = { id: "p1", status: "aguardando_pagamento", asaas_payment_id: "pay_1" };
    const fake = fakeSupabase({ compras_coletivas: atual, compras_coletivas_pedidos: { data: [pend] } });
    const novos = [{ nome: "Manga Longa", preco: 129.9 }, { nome: "Manga Curta", preco: 119.9 }];
    await expect(salvarLista(fake.cliente, "u1", "L1", { ...dados, modelos: novos }, apaga)).resolves.toBe("L1");
    expect(apaga.deletePayment).toHaveBeenCalledWith("pay_1");
    expect(fake.chamadas.some((c) => c.tabela === "compras_coletivas_pedidos" && c.metodo === "update" && (c.args[0] as { status: string }).status === "cancelado")).toBe(true);
  });
  it("lista fechada não edita", async () => {
    const fake = fakeSupabase({ compras_coletivas: { data: { preco: 150, tamanhos: [], status: "fechada" } } });
    await expect(salvarLista(fake.cliente, "u1", "L1", dados)).rejects.toBeInstanceOf(ListaInvalida);
  });
});

describe("definirAtiva, fechar e cancelar", () => {
  it("ativar lista que não está aberta é recusado", async () => {
    await expect(definirAtiva(fakeSupabase({ compras_coletivas: { data: [] } }).cliente, "L1", true)).rejects.toBeInstanceOf(ListaInvalida);
    await expect(definirAtiva(fakeSupabase({ compras_coletivas: { data: [{ id: "L1" }] } }).cliente, "L1", true)).resolves.toBeUndefined();
  });
  const asaas = { deletePayment: vi.fn(async () => ({})) };
  const lista = { id: "L1", ativa: true, status: "aberta", data_limite: "2999-01-01", minimo: 2 };
  const pedido = (id: string, status: string) => ({ id, comprador_nome: id, tamanho: "M", valor: 100, status, pago_em: "2026-12-01T10:00:00Z", lista_id: "L1", asaas_payment_id: `pay_${id}` });
  it("fechar sem o mínimo é recusado e não altera nada", async () => {
    const fake = fakeSupabase({ compras_coletivas: { data: lista }, compras_coletivas_pedidos: { data: [pedido("a", "pago")] } });
    await expect(fecharLista(fake.cliente, asaas, "L1", "2026-12-10")).rejects.toThrow(/mínimo/i);
    expect(fake.chamadas.some((c) => c.metodo === "update")).toBe(false);
  });
  it("fechar com o mínimo trava a lista e descarta os PIX sem pagamento", async () => {
    asaas.deletePayment.mockClear();
    const fake = fakeSupabase({
      compras_coletivas: (m) => (m.includes("update") ? { data: [{ id: "L1" }] } : { data: lista }),
      // O fake ignora filtros: a leitura dos pendentes (2 `eq`: lista e status) devolve só o PIX sem pagamento; o resumo (1 `eq`), todos.
      compras_coletivas_pedidos: (m) => ({ data: m.filter((x) => x === "eq").length >= 2 ? [pedido("c", "aguardando_pagamento")] : [pedido("a", "pago"), pedido("b", "pago"), pedido("c", "aguardando_pagamento")] }),
    });
    const r = await fecharLista(fake.cliente, asaas, "L1", "2026-12-10");
    expect(r.pixDescartados).toBe(1);
    expect(asaas.deletePayment).toHaveBeenCalledWith("pay_c");
    const up = fake.chamadas.find((c) => c.tabela === "compras_coletivas" && c.metodo === "update")!.args[0] as Record<string, unknown>;
    expect(up).toMatchObject({ status: "fechada", ativa: false });
  });
  it("cancelar avisa quantos pagos precisam de estorno", async () => {
    const fake = fakeSupabase({
      compras_coletivas: { data: [{ id: "L1" }] },
      compras_coletivas_pedidos: { data: [pedido("a", "pago")] },
    });
    const r = await cancelarLista(fake.cliente, asaas, "L1");
    expect(r.pagosParaEstornar).toBe(1);
  });
});
