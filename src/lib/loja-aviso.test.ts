import { describe, expect, it } from "vitest";
import { NUMERO_DO_AVISO_PADRAO, numeroDoAviso, textoDoAviso, type DadosDoAviso } from "./loja-aviso";

describe("numeroDoAviso", () => {
  it("sem configuração usa o número do dono; com DDD sem país põe o 55", () => {
    expect(numeroDoAviso({})).toBe("5561994415050");
    expect(NUMERO_DO_AVISO_PADRAO).toBe("5561994415050");
    expect(numeroDoAviso({ LOJA_AVISO_WHATSAPP: "(61) 99999-1111" })).toBe("5561999991111");
    expect(numeroDoAviso({ LOJA_AVISO_WHATSAPP: "+55 11 98888-7777" })).toBe("5511988887777");
  });
  it("'desligado' apaga o aviso; valor estranho cai no número padrão (melhor avisar do que ficar mudo)", () => {
    expect(numeroDoAviso({ LOJA_AVISO_WHATSAPP: "desligado" })).toBeNull();
    expect(numeroDoAviso({ LOJA_AVISO_WHATSAPP: "abc" })).toBe(NUMERO_DO_AVISO_PADRAO);
  });
});

const base: DadosDoAviso = {
  codigo: "A1B2C3D4",
  nome: "Luis Eduardo",
  total: 99.9,
  frete: 10,
  entrega: "domicilio",
  cidade: "Brasília",
  uf: "DF",
  itens: [{ nome: "Camiseta XY", tamanho: "M", quantidade: 2, preco: 44.95 }],
  youdraw: { enviado: true, codigo: "YD-77", custo: 61.5, erro: null },
};

describe("textoDoAviso", () => {
  it("entrega em casa com pedido criado: quem comprou, o quê, quanto entrou e o repasse à YouDraw", () => {
    const t = textoDoAviso(base);
    expect(t).toContain("*Nova compra paga na +Progressive Shop* (#A1B2C3D4)");
    expect(t).toContain("Luis Eduardo comprou:");
    expect(t).toContain("• 2× Camiseta XY (M) — R$ 89,90");
    expect(t).toContain("Total recebido: R$ 99,90 (inclui frete de R$ 10,00)");
    expect(t).toContain("Entrega em casa (Brasília/DF)");
    expect(t).toContain("código YD-77");
    expect(t).toContain("*Faça o repasse para a YouDraw*");
    expect(t).toContain("custo de R$ 61,50");
    expect(t).not.toContain("não foi criado");
  });

  it("pedido que não chegou à YouDraw avisa o erro e o que fazer", () => {
    const t = textoDoAviso({ ...base, youdraw: { enviado: false, codigo: null, custo: null, erro: "sku_invalido: SKU X" } });
    expect(t).toContain("*não foi criado* na YouDraw: sku_invalido: SKU X");
    expect(t).toContain("*Enviar para a YouDraw*");
    expect(t).not.toContain("Faça o repasse");
  });

  it("retirada na academia: nada a repassar", () => {
    const { youdraw: _semYouDraw, ...semYd } = base;
    const t = textoDoAviso({ ...semYd, entrega: "retirada", frete: 0, itens: [{ nome: "Rash guard", tamanho: null, quantidade: 1, preco: 99.9 }] });
    expect(t).toContain("• 1× Rash guard — R$ 99,90");
    expect(t).toContain("Retirada na academia");
    expect(t).toContain("Nada a repassar");
    expect(t).not.toContain("frete");
  });

  it("sem custo conhecido não inventa valor", () => {
    const t = textoDoAviso({ ...base, youdraw: { enviado: true, codigo: null, custo: null, erro: null } });
    expect(t).toContain("*Faça o repasse para a YouDraw* no painel deles (Pedidos), para seguir com a encomenda.");
    expect(t).not.toContain("custo de");
  });
});
