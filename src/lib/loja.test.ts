import { describe, expect, it } from "vitest";
import {
  adicionarAoCarrinho,
  agruparPorEstampa,
  generoDe,
  percentualDeDesconto,
  precoOriginalValido,
  aplicarOfertas,
  reconciliarPrecos,
  opcoesDaEstampa,
  nomeDaEstampa,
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

describe("agruparPorEstampa", () => {
  const p = (slug: string, estampa: string | null, cor: string | null, extra: Partial<{ corHex: string | null; esgotado: boolean; nome: string }> = {}) => ({
    slug,
    nome: extra.nome ?? `${estampa ?? slug} - ${cor ?? ""}`,
    estampa,
    cor,
    corHex: extra.corHex ?? null,
    esgotado: extra.esgotado ?? false,
  });

  it("junta as cores da mesma estampa num cartão só, mantendo a ordem da loja", () => {
    const grupos = agruparPorEstampa([
      p("street-preto", "Streetwear", "Preto", { corHex: "#000000" }),
      p("kimono", null, null, { nome: "Kimono" }),
      p("street-marinho", "Streetwear", "Marinho", { corHex: "#1b2a4a", esgotado: true }),
    ]);
    expect(grupos.map((g) => g.slug)).toEqual(["street-preto", "kimono"]);
    expect(grupos[0]!.cores).toEqual([
      { slug: "street-preto", cor: "Preto", corHex: "#000000", esgotado: false },
      { slug: "street-marinho", cor: "Marinho", corHex: "#1b2a4a", esgotado: true },
    ]);
    expect(grupos[1]!.cores).toEqual([{ slug: "kimono", cor: "Kimono", corHex: null, esgotado: false }]);
  });

  it("compara a estampa sem diferenciar maiúsculas e espaços nas pontas", () => {
    const grupos = agruparPorEstampa([p("a", "Arte Suave", "Preto"), p("b", " arte suave ", "Azul")]);
    expect(grupos).toHaveLength(1);
    expect(grupos[0]!.cores.map((c) => c.slug)).toEqual(["a", "b"]);
  });

  it("produtos sem estampa nunca se juntam", () => {
    expect(agruparPorEstampa([p("a", null, null), p("b", "", null)])).toHaveLength(2);
  });

  it("nome da estampa: usa a estampa e, sem ela, o nome do produto", () => {
    expect(nomeDaEstampa({ nome: "Streetwear - Preto", estampa: "Streetwear" })).toBe("Streetwear");
    expect(nomeDaEstampa({ nome: "Kimono", estampa: null })).toBe("Kimono");
  });
});

describe("modelos da estampa", () => {
  const p = (slug: string, modelo: string | null, cor: string, preco: number, esgotado = false) => ({ slug, nome: slug, estampa: "KIDS", modelo, cor, corHex: null, preco, esgotado });
  const todos = [
    p("cam-preto", "Camiseta", "Preto", 80),
    p("cam-branco", "Camiseta", "Branco", 80),
    p("mol-preto", "Moletom", "Preto", 150),
    p("mol-branco", "Moletom", "Branco", 150, true),
  ];

  it("vitrine: um cartão só, bolinhas só do primeiro modelo e preço 'a partir de'", () => {
    const g = agruparPorEstampa(todos);
    expect(g).toHaveLength(1);
    expect(g[0]!.cores.map((c) => c.slug)).toEqual(["cam-preto", "cam-branco"]);
    expect(g[0]!.precoMinimo).toBe(80);
    expect(g[0]!.variosPrecos).toBe(true);
  });

  it("vitrine: sem preços diferentes não vira 'a partir de'", () => {
    expect(agruparPorEstampa([p("a", null, "Preto", 80), p("b", null, "Branco", 80)])[0]!.variosPrecos).toBe(false);
  });

  it("página: cores do modelo atual e cada modelo leva à mesma cor", () => {
    const o = opcoesDaEstampa(todos[2]!, todos);
    expect(o.cores.map((c) => c.slug)).toEqual(["mol-preto", "mol-branco"]);
    expect(o.modelos.map((m) => [m.modelo, m.slug, m.preco])).toEqual([["Camiseta", "cam-preto", 80], ["Moletom", "mol-preto", 150]]);
  });

  it("página: modelo sem a cor atual cai no primeiro produto dele; esgotado só se todas as cores estão", () => {
    const o = opcoesDaEstampa(todos[3]!, [...todos, p("cam-azul", "Camiseta", "Azul", 80)]);
    expect(o.modelos.find((m) => m.modelo === "Camiseta")!.slug).toBe("cam-branco");
    expect(o.modelos.find((m) => m.modelo === "Moletom")!.esgotado).toBe(false);
  });

  it("sem modelos cadastrados: como antes (todas as irmãs são cores, nenhum modelo)", () => {
    const sem = [p("a", null, "Preto", 80), p("b", null, "Branco", 80)];
    const o = opcoesDaEstampa(sem[0]!, sem);
    expect(o.cores).toHaveLength(2);
    expect(o.modelos).toEqual([]);
  });
});

describe("feminino e masculino da mesma estampa", () => {
  const q = (slug: string, modelo: string, categoria: string, cor = "Preto", preco = 100) => ({ slug, nome: slug, estampa: "Arte", modelo, categoria, cor, corHex: null, preco, esgotado: false });
  const todos = [
    q("short-fem", "Short Dryfit 2 em 1 Feminino", "Feminino"),
    q("moletom", "Moletom Canguru", "Moletons"),
    q("cropped", "Cropped Lady Back", "Feminino"),
    q("dry-masc", "Camiseta Dryfit Masculina", "Camisetas"),
  ];

  it("gênero pelo nome/categoria", () => {
    expect(generoDe({ modelo: "Cropped Lady Back" })).toBe("feminino");
    expect(generoDe({ modelo: "Camiseta Oversized", categoria: "Feminino" })).toBe("feminino");
    expect(generoDe({ modelo: "Camiseta Dryfit Masculina" })).toBe("masculino");
    expect(generoDe({ modelo: "Moletom Careca", categoria: "Moletons" })).toBe("masculino");
  });

  it("vitrine: dois cartões (um por gênero), com rótulo", () => {
    const g = agruparPorEstampa(todos);
    expect(g.map((x) => [x.slug, x.rotuloGenero])).toEqual([["short-fem", "Feminino"], ["moletom", "Masculino"]]);
  });

  it("estampa só com um gênero: sem rótulo; sem modelo: nunca divide", () => {
    expect(agruparPorEstampa([q("a", "Camiseta", "Camisetas"), q("b", "Moletom", "Moletons")])[0]!.rotuloGenero).toBeNull();
    const sem = [{ slug: "x", nome: "x", estampa: "E", cor: "Preto", corHex: null, esgotado: false, categoria: "Feminino" }, { slug: "y", nome: "y", estampa: "E", cor: "Branco", corHex: null, esgotado: false, categoria: "Camisetas" }];
    expect(agruparPorEstampa(sem)).toHaveLength(1);
  });

  it("página: modelos só do gênero atual e troca de gênero à parte", () => {
    const o = opcoesDaEstampa(todos[1]!, todos);
    expect(o.modelos.map((m) => m.slug)).toEqual(["moletom", "dry-masc"]);
    expect(o.generos.map((g) => [g.rotulo, g.slug, g.atual])).toEqual([["Masculino", "moletom", true], ["Feminino", "short-fem", false]]);
    const f = opcoesDaEstampa(todos[0]!, todos);
    expect(f.modelos.map((m) => m.slug)).toEqual(["short-fem", "cropped"]);
    expect(f.generos.find((g) => g.atual)!.rotulo).toBe("Feminino");
  });
});

describe("oferta (preço original riscado)", () => {
  it("só é oferta se o original for maior que o preço", () => {
    expect(precoOriginalValido(114.9, 68.9)).toBe(114.9);
    expect(precoOriginalValido(68.9, 68.9)).toBeNull();
    expect(precoOriginalValido(50, 68.9)).toBeNull();
    expect(precoOriginalValido(null, 68.9)).toBeNull();
    expect(precoOriginalValido(undefined, 68.9)).toBeNull();
    expect(precoOriginalValido(Number.NaN, 68.9)).toBeNull();
  });

  it("percentual de desconto", () => {
    expect(percentualDeDesconto(114.9, 68.9)).toBe(40);
    expect(percentualDeDesconto(100, 75)).toBe(25);
  });

  it("o carrinho e a validação cobram o PREÇO, nunca o original", () => {
    const catalogo = new Map([["p1", { id: "p1", nome: "Camiseta", preco: 68.9, ativo: true, esgotado: false, tamanhos: [], tamanhos_esgotados: [] }]]);
    const r = validarItens([{ produtoId: "p1", tamanho: null, quantidade: 2 }], catalogo);
    expect(r.total).toBe(137.8);
  });

  it("vitrine: grupo marca oferta quando algum produto tem original", () => {
    const base = { nome: "x", estampa: "E", modelo: "Camiseta", cor: "Preto", corHex: null, esgotado: false };
    const g = agruparPorEstampa([{ ...base, slug: "a", preco: 68.9, precoOriginal: 114.9 }, { ...base, slug: "b", preco: 68.9, precoOriginal: null }]);
    expect(g[0]!.emOferta).toBe(true);
    expect(agruparPorEstampa([{ ...base, slug: "c", preco: 68.9, precoOriginal: null }])[0]!.emOferta).toBe(false);
  });
});

describe("carrinho acerta preços com a loja", () => {
  const it1 = { produtoId: "p1", slug: "a", nome: "A", preco: 114.9, tamanho: "M", quantidade: 1, imagemId: null };
  const it2 = { ...it1, produtoId: "p2", preco: 50 };
  it("atualiza o preço do item em oferta e mantém o resto", () => {
    const r = reconciliarPrecos([it1, it2], new Map([["p1", 68.9], ["p2", 50]]));
    expect(r.map((i) => i.preco)).toEqual([68.9, 50]);
  });
  it("sem mudança devolve o MESMO array; produto fora da loja ou preço inválido não mexe", () => {
    const c = [it1, it2];
    expect(reconciliarPrecos(c, new Map([["p1", 114.9]]))).toBe(c);
    expect(reconciliarPrecos(c, new Map([["x", 1]]))).toBe(c);
    expect(reconciliarPrecos(c, new Map([["p1", 0]]))).toBe(c);
  });
});

describe("aplicarOfertas (chave geral das ofertas)", () => {
  it("ligadas: paga o preço promocional e o original aparece riscado", () => {
    expect(aplicarOfertas(68.9, 114.9, true)).toEqual({ preco: 68.9, precoOriginal: 114.9 });
  });
  it("desligadas: volta ao valor original, sem risco", () => {
    expect(aplicarOfertas(68.9, 114.9, false)).toEqual({ preco: 114.9, precoOriginal: null });
  });
  it("produto sem original válido nunca muda, com a chave como estiver", () => {
    for (const lig of [true, false]) {
      expect(aplicarOfertas(99.9, null, lig)).toEqual({ preco: 99.9, precoOriginal: null });
      expect(aplicarOfertas(99.9, undefined, lig)).toEqual({ preco: 99.9, precoOriginal: null });
      expect(aplicarOfertas(99.9, 80, lig)).toEqual({ preco: 99.9, precoOriginal: null });
      expect(aplicarOfertas(99.9, 99.9, lig)).toEqual({ preco: 99.9, precoOriginal: null });
    }
  });
});