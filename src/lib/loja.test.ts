import { describe, expect, it } from "vitest";
import {
  adicionarAoCarrinho,
  alterarQuantidade,
  codigoDoPedido,
  lerCarrinho,
  PedidoInvalido,
  slugificar,
  totalDoCarrinho,
  validarItens,
  type ItemCarrinho,
  type ProdutoLoja,
} from "./loja";

const produto = (o: Partial<ProdutoLoja> = {}): ProdutoLoja => ({
  id: "p1",
  nome: "Camiseta Progressive",
  preco: 79.9,
  ativo: true,
  esgotado: false,
  tamanhos: ["P", "M", "G"],
  tamanhos_esgotados: ["G"],
  ...o,
});
const cat = (...ps: ProdutoLoja[]) => new Map(ps.map((p) => [p.id, p]));

describe("slugificar", () => {
  it("tira acento, espaço e símbolo", () => {
    expect(slugificar("Kimono Core — Edição Preta!")).toBe("kimono-core-edicao-preta");
  });
});

describe("validarItens (preço e estoque são do servidor)", () => {
  it("soma pelo preço do catálogo, não pelo do carrinho", () => {
    const r = validarItens([{ produtoId: "p1", tamanho: "M", quantidade: 3 }], cat(produto()));
    expect(r.total).toBe(239.7);
    expect(r.itens[0]!.subtotal).toBe(239.7);
  });
  it("recusa tamanho que não existe, esgotado ou ausente", () => {
    expect(() => validarItens([{ produtoId: "p1", tamanho: "XG", quantidade: 1 }], cat(produto()))).toThrow(PedidoInvalido);
    expect(() => validarItens([{ produtoId: "p1", tamanho: "G", quantidade: 1 }], cat(produto()))).toThrow(/esgotado/);
    expect(() => validarItens([{ produtoId: "p1", tamanho: null, quantidade: 1 }], cat(produto()))).toThrow(/tamanho/);
  });
  it("produto sem tamanhos ignora o tamanho enviado", () => {
    const r = validarItens([{ produtoId: "p1", tamanho: "M", quantidade: 1 }], cat(produto({ tamanhos: [], tamanhos_esgotados: [] })));
    expect(r.itens[0]!.tamanho).toBeNull();
  });
  it("recusa inativo, esgotado, inexistente, quantidade ruim, carrinho vazio e item repetido", () => {
    const um = { produtoId: "p1", tamanho: "M", quantidade: 1 };
    expect(() => validarItens([um], cat(produto({ ativo: false })))).toThrow(PedidoInvalido);
    expect(() => validarItens([um], cat(produto({ esgotado: true })))).toThrow(/esgotado/);
    expect(() => validarItens([{ ...um, produtoId: "zzz" }], cat(produto()))).toThrow(PedidoInvalido);
    expect(() => validarItens([{ ...um, quantidade: 0 }], cat(produto()))).toThrow(/Quantidade/);
    expect(() => validarItens([{ ...um, quantidade: 11 }], cat(produto()))).toThrow(/Quantidade/);
    expect(() => validarItens([{ ...um, quantidade: 1.5 }], cat(produto()))).toThrow(/Quantidade/);
    expect(() => validarItens([], cat(produto()))).toThrow(/vazio/);
    expect(() => validarItens([um, um], cat(produto()))).toThrow(/repetido/);
  });
});

describe("carrinho", () => {
  const item = (o: Partial<ItemCarrinho> = {}): ItemCarrinho => ({ produtoId: "p1", slug: "camiseta", nome: "Camiseta", preco: 50, tamanho: "M", quantidade: 1, imagemId: null, ...o });

  it("mesmo produto e tamanho soma a quantidade; tamanho diferente é outra linha", () => {
    let c = adicionarAoCarrinho([], item());
    c = adicionarAoCarrinho(c, item());
    c = adicionarAoCarrinho(c, item({ tamanho: "P" }));
    expect(c).toHaveLength(2);
    expect(c[0]!.quantidade).toBe(2);
  });
  it("limita a 10 por item e remove ao zerar", () => {
    let c = adicionarAoCarrinho([], item({ quantidade: 9 }));
    c = adicionarAoCarrinho(c, item({ quantidade: 5 }));
    expect(c[0]!.quantidade).toBe(10);
    expect(alterarQuantidade(c, "p1|M", 0)).toEqual([]);
  });
  it("total em centavos", () => {
    expect(totalDoCarrinho([item({ preco: 19.9, quantidade: 3 })])).toBe(59.7);
  });
  it("lerCarrinho descarta lixo", () => {
    expect(lerCarrinho("não é json")).toEqual([]);
    expect(lerCarrinho('{"a":1}')).toEqual([]);
    const lido = lerCarrinho(JSON.stringify([item(), { produtoId: 1 }, item({ preco: -5 }), item({ quantidade: 99 })]));
    expect(lido).toHaveLength(2);
    expect(lido[1]!.quantidade).toBe(10);
  });
});

describe("codigoDoPedido", () => {
  it("8 caracteres maiúsculos", () => {
    expect(codigoDoPedido("a1b2c3d4-0000-4000-8000-000000000000")).toBe("A1B2C3D4");
  });
});

import { resumirFaturamento } from "./loja";

describe("resumirFaturamento (saldo da loja, separado da academia)", () => {
  const p = (status: string, total: number, pagoEm: string | null) => ({ status, total, pagoEm });

  it("soma só o que foi pago, pelo mês do PAGAMENTO e no horário de Brasília", () => {
    const r = resumirFaturamento(
      [
        p("pago", 100, "2026-11-12T15:00:00Z"), // hoje
        p("entregue", 50.5, "2026-11-03T12:00:00Z"), // mês atual
        p("pago", 200, "2026-10-31T23:30:00Z"), // 20:30 de 31/10 em Brasília: outubro
        p("pago", 10, "2026-11-01T02:00:00Z"), // 23:00 de 31/10 em Brasília: ainda outubro
        p("aguardando_pagamento", 999, null),
        p("cancelado", 888, null),
      ],
      "2026-11-12",
    );
    expect(r.hoje).toEqual({ total: 100, pedidos: 1, ticketMedio: 100 });
    expect(r.mesAtual).toEqual({ total: 150.5, pedidos: 2, ticketMedio: 75.25 });
    expect(r.mesAnterior.total).toBe(210);
    expect(r.geral.total).toBe(360.5);
    expect(r.aguardando).toEqual({ pedidos: 1, total: 999 });
    expect(r.paraEntregar).toBe(3);
  });

  it("série dos últimos 6 meses atravessa a virada de ano", () => {
    const r = resumirFaturamento([p("pago", 30, "2026-01-15T12:00:00Z"), p("pago", 20, "2025-09-10T12:00:00Z")], "2026-02-05");
    expect(r.porMes.map((m) => m.mes)).toEqual(["2025-09", "2025-10", "2025-11", "2025-12", "2026-01", "2026-02"]);
    expect(r.porMes[0]!.total).toBe(20);
    expect(r.porMes[4]!.total).toBe(30);
    expect(r.mesAnterior.total).toBe(30);
  });

  it("sem pedidos: tudo zerado, sem dividir por zero", () => {
    const r = resumirFaturamento([], "2026-11-12");
    expect(r.geral).toEqual({ total: 0, pedidos: 0, ticketMedio: 0 });
  });
});
