import { describe, expect, it } from "vitest";
import { ehReferenciaLista, idDoPedidoDaReferencia, normalizarTamanhos, podeFechar, resumirLista, situacaoDaLista, textoDoPedido, type PedidoResumo } from "./compra-coletiva";

const base = { ativa: true, status: "aberta" as const, dataLimite: "2026-12-20", hoje: "2026-12-10", pagos: 4, minimo: 10 };
const ped = (id: string, o: Partial<PedidoResumo> = {}): PedidoResumo => ({ id, nome: id, tamanho: "M", valor: 100, status: "pago", pagoEm: "2026-12-01T10:00:00Z", ...o });

describe("situacaoDaLista", () => {
  it("aberta, ativa e no prazo aceita pedidos e conta o que falta", () => {
    expect(situacaoDaLista(base)).toMatchObject({ aceitaPedidos: true, faltam: 6, atingiuMinimo: false, motivo: null });
  });
  it("no próprio dia da data limite ainda aceita; no dia seguinte não", () => {
    expect(situacaoDaLista({ ...base, hoje: "2026-12-20" }).aceitaPedidos).toBe(true);
    expect(situacaoDaLista({ ...base, hoje: "2026-12-21" })).toMatchObject({ aceitaPedidos: false, prazoVencido: true });
  });
  it("desativada, fechada e cancelada não aceitam", () => {
    expect(situacaoDaLista({ ...base, ativa: false }).aceitaPedidos).toBe(false);
    expect(situacaoDaLista({ ...base, status: "fechada" }).motivo).toMatch(/fechada/i);
    expect(situacaoDaLista({ ...base, status: "cancelada" }).motivo).toMatch(/cancelada/i);
  });
  it("passando do mínimo, faltam 0 e atingiu", () => {
    expect(situacaoDaLista({ ...base, pagos: 12 })).toMatchObject({ faltam: 0, atingiuMinimo: true });
  });
});

describe("normalizarTamanhos", () => {
  it("limpa, põe em maiúsculas e tira repetidos e vazios", () => {
    expect(normalizarTamanhos([" p", "M", "m", "", "gg ", "x".repeat(13)])).toEqual(["P", "M", "GG"]);
  });
});

describe("resumirLista", () => {
  it("conta só os pagos, soma o arrecadado e agrupa por tamanho", () => {
    const r = resumirLista([
      ped("a", { tamanho: "M", pagoEm: "2026-12-02T10:00:00Z" }),
      ped("b", { tamanho: "G", pagoEm: "2026-12-01T10:00:00Z", valor: 120.5 }),
      ped("c", { tamanho: "M", pagoEm: "2026-12-03T10:00:00Z" }),
      ped("d", { status: "aguardando_pagamento", pagoEm: null }),
      ped("e", { status: "reembolsado" }),
    ]);
    expect(r).toMatchObject({ pagos: 3, aguardando: 1, arrecadado: 320.5 });
    expect(r.porTamanho).toEqual([{ tamanho: "G", quantidade: 1 }, { tamanho: "M", quantidade: 2 }]);
    expect(r.fila.map((p) => [p.id, p.posicao])).toEqual([["b", 1], ["a", 2], ["c", 3]]);
  });
  it("produto sem tamanho vira 'Único'", () => {
    expect(resumirLista([ped("a", { tamanho: null })]).porTamanho).toEqual([{ tamanho: "Único", quantidade: 1 }]);
  });
  it("texto do pedido lista tamanhos e total", () => {
    expect(textoDoPedido("Rashguard", resumirLista([ped("a"), ped("b", { tamanho: "G" })]))).toBe("Pedido: Rashguard\nTotal: 2 peças\n- G: 1\n- M: 1");
  });
});

describe("podeFechar e referência", () => {
  it("só fecha aberta e com o mínimo", () => {
    expect(podeFechar({ atingiuMinimo: true }, "aberta")).toEqual({ ok: true });
    expect(podeFechar({ atingiuMinimo: false }, "aberta")).toMatchObject({ ok: false });
    expect(podeFechar({ atingiuMinimo: true }, "fechada")).toMatchObject({ ok: false });
  });
  it("referência do Asaas", () => {
    expect(ehReferenciaLista("lista:abc")).toBe(true);
    expect(ehReferenciaLista("loja:abc")).toBe(false);
    expect(ehReferenciaLista("lista:")).toBe(false);
    expect(ehReferenciaLista(null)).toBe(false);
    expect(idDoPedidoDaReferencia("lista:abc")).toBe("abc");
  });
});
