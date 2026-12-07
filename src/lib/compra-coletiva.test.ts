import { describe, expect, it } from "vitest";
import { ehReferenciaLista, idDoPedidoDaReferencia, itensDoPedido, rotuloDosItens, lerModelos, normalizarModelos, normalizarTamanhos, podeFechar, precoDoPedido, textoDosModelos, resumirLista, situacaoDaLista, textoDoPedido, type PedidoResumo } from "./compra-coletiva";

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

describe("modelos com preço (manga longa e curta)", () => {
  const modelos = [{ nome: "Manga Longa", preco: 129.9 }, { nome: "Manga Curta", preco: 119.9 }];
  it("lê o texto do admin, uma linha por modelo, e devolve igual", () => {
    expect(lerModelos("Manga Longa = 129,90\nManga Curta = 119,90")).toEqual(modelos);
    expect(lerModelos("Manga Longa; R$ 1.129,90\nlixo sem preço")).toEqual([{ nome: "Manga Longa", preco: 1129.9 }]);
    expect(lerModelos(textoDosModelos(modelos))).toEqual(modelos);
  });
  it("limpa repetidos (sem diferenciar maiúsculas), preço baixo e nome vazio", () => {
    expect(normalizarModelos([{ nome: " manga longa ", preco: 129.9 }, { nome: "MANGA LONGA", preco: 99 }, { nome: "", preco: 50 }, { nome: "Barato", preco: 1 }])).toEqual([{ nome: "manga longa", preco: 129.9 }]);
  });
  it("cada modelo cobra o seu preço; sem escolher ou modelo inventado é recusado", () => {
    expect(precoDoPedido(119.9, modelos, "Manga Longa")).toEqual({ ok: true, valor: 129.9, modelo: "Manga Longa" });
    expect(precoDoPedido(119.9, modelos, "manga curta")).toEqual({ ok: true, valor: 119.9, modelo: "Manga Curta" });
    expect(precoDoPedido(119.9, modelos, null)).toMatchObject({ ok: false });
    expect(precoDoPedido(119.9, modelos, "Regata")).toMatchObject({ ok: false });
  });
  it("lista sem modelos cobra o preço único e ignora o que o navegador mandar", () => {
    expect(precoDoPedido(149.9, [], "Manga Longa")).toEqual({ ok: true, valor: 149.9, modelo: null });
  });
  it("o pedido ao fornecedor separa por modelo e tamanho", () => {
    const r = resumirLista([ped("a", { modelo: "Manga Longa", tamanho: "M" }), ped("b", { modelo: "Manga Curta", tamanho: "M" }), ped("c", { modelo: "Manga Longa", tamanho: "M" })]);
    expect(r.porTamanho).toEqual([{ tamanho: "Manga Curta · M", quantidade: 1 }, { tamanho: "Manga Longa · M", quantidade: 2 }]);
    expect(r.fila[0]!.rotulo).toBe("Manga Longa · M");
  });
});
describe("carrinho: várias peças por pedido", () => {
  const ped = (o: Partial<PedidoResumo> & { id: string }): PedidoResumo => ({ nome: "Ana", tamanho: "G", valor: 100, status: "pago", pagoEm: "2026-12-01T10:00:00Z", ...o });

  it("rotuloDosItens agrupa peças iguais e mantém a ordem", () => {
    expect(rotuloDosItens([{ modelo: "Manga Longa", tamanho: "G" }])).toBe("Manga Longa · G");
    expect(
      rotuloDosItens([
        { modelo: "Manga Longa", tamanho: "G" },
        { modelo: "Manga Curta", tamanho: "M" },
        { modelo: "Manga Curta", tamanho: "M" },
      ]),
    ).toBe("Manga Longa · G, 2× Manga Curta · M");
  });

  it("itensDoPedido: pedido antigo (sem itens) vale uma peça", () => {
    expect(itensDoPedido({ modelo: null, tamanho: "M" })).toEqual([{ modelo: null, tamanho: "M" }]);
    expect(itensDoPedido({ modelo: null, tamanho: "M", itens: [{ modelo: null, tamanho: "G" }, { modelo: null, tamanho: "P" }] })).toHaveLength(2);
  });

  it("resumirLista conta PEÇAS dos pedidos pagos (o mínimo e o pedido ao fornecedor)", () => {
    const r = resumirLista([
      ped({ id: "a", itens: [{ modelo: null, tamanho: "G" }, { modelo: null, tamanho: "M" }], valor: 200 }),
      ped({ id: "b", tamanho: "G", pagoEm: "2026-12-02T10:00:00Z" }),
      ped({ id: "c", status: "aguardando_pagamento", itens: [{ modelo: null, tamanho: "P" }] }),
    ]);
    expect(r.pagos).toBe(3);
    expect(r.pedidosPagos).toBe(2);
    expect(r.aguardando).toBe(1);
    expect(r.arrecadado).toBe(300);
    expect(r.porTamanho).toEqual([
      { tamanho: "G", quantidade: 2 },
      { tamanho: "M", quantidade: 1 },
    ]);
    expect(r.fila[0]).toMatchObject({ posicao: 1, pecas: 2, rotulo: "G, M" });
  });
});
