import { describe, expect, it } from "vitest";
import {
  PADRAO_KIMONO,
  calcularPlano,
  cotaPelaRegra,
  dataEncerramento,
  gerarVencimentos,
  podeAvancarEntrega,
  podeMudarSituacao,
  proximaCotaLivre,
  sugerirCodigo,
} from "./regras";

describe("calcularPlano", () => {
  it("kimono padrão: R$ 450 + 10% = R$ 495 em 10 x R$ 49,50", () => {
    const p = calcularPlano(PADRAO_KIMONO.valorProduto, PADRAO_KIMONO.taxaPct, PADRAO_KIMONO.parcelas);
    expect(p.valorTaxa).toBe(45);
    expect(p.valorTotal).toBe(495);
    expect(p.valores).toHaveLength(10);
    expect(new Set(p.valores)).toEqual(new Set([49.5]));
  });
  it("a soma das parcelas é sempre o total, com a sobra na última", () => {
    const p = calcularPlano(100, 10, 3); // 110 / 3
    expect(p.valores).toEqual([36.66, 36.66, 36.68]);
    expect(Math.round(p.valores.reduce((a, b) => a + b, 0) * 100)).toBe(11000);
  });
  it("recusa dados inválidos", () => {
    expect(() => calcularPlano(0, 10, 10)).toThrow();
    expect(() => calcularPlano(450, -1, 10)).toThrow();
    expect(() => calcularPlano(450, 10, 0)).toThrow();
    expect(() => calcularPlano(450, 10, 2.5)).toThrow();
  });
});

describe("gerarVencimentos", () => {
  it("mensal, no dia escolhido", () => {
    expect(gerarVencimentos("2026-11-09", 10, 3)).toEqual(["2026-11-10", "2026-12-10", "2027-01-10"]);
  });
  it("dia que já passou vai para o mês seguinte", () => {
    expect(gerarVencimentos("2026-11-20", 10, 2)).toEqual(["2026-12-10", "2027-01-10"]);
  });
  it("dia 31 usa o último dia dos meses curtos", () => {
    expect(gerarVencimentos("2027-01-01", 31, 3)).toEqual(["2027-01-31", "2027-02-28", "2027-03-31"]);
  });
  it("virada de ano com 10 parcelas", () => {
    const v = gerarVencimentos("2026-11-01", 5, 10);
    expect(v[0]).toBe("2026-11-05");
    expect(v[9]).toBe("2027-08-05");
    expect(dataEncerramento("2026-11-01", 5, 10)).toBe("2027-08-05");
  });
  it("recusa data ou dia inválidos", () => {
    expect(() => gerarVencimentos("11/2026", 10, 1)).toThrow();
    expect(() => gerarVencimentos("2026-11-01", 0, 1)).toThrow();
  });
});

describe("cotas, código e transições", () => {
  it("acha a primeira cota livre ou null se cheio", () => {
    expect(proximaCotaLivre([1, 2, 4], 5)).toBe(3);
    expect(proximaCotaLivre([1, 2], 2)).toBeNull();
    expect(proximaCotaLivre([], 3)).toBe(1);
    // ilimitado: reaproveita buraco ou abre a próxima
    expect(proximaCotaLivre([1, 2, 4], null)).toBe(3);
    expect(proximaCotaLivre([1, 2, 3], null)).toBe(4);
    expect(proximaCotaLivre([], null)).toBe(1);
  });
  it("sugere código", () => {
    expect(sugerirCodigo("Kimono Progressive", 2026, 1)).toBe("KIM-2026-01");
    expect(sugerirCodigo("123", 2026, 12)).toBe("GRP-2026-12");
  });
  it("situação do grupo só anda por caminhos válidos", () => {
    expect(podeMudarSituacao("em_formacao", "ativo")).toBe(false);
    expect(podeMudarSituacao("aguardando_aprovacao", "ativo")).toBe(true);
    expect(podeMudarSituacao("ativo", "suspenso")).toBe(true);
    expect(podeMudarSituacao("encerrado", "ativo")).toBe(false);
  });
  it("entrega avança uma etapa por vez", () => {
    expect(podeAvancarEntrega("contemplado", "em_validacao")).toBe(true);
    expect(podeAvancarEntrega("contemplado", "entregue")).toBe(false);
    expect(podeAvancarEntrega("entregue", "liberado")).toBe(false);
  });
});

import { calcularDesistencia, gerarRegulamento } from "./regras";

describe("calcularDesistencia", () => {
  it("até 7 dias devolve tudo (o 7º dia ainda vale)", () => {
    const r = calcularDesistencia({ pago: 99, adesao: "2026-11-01", hoje: "2026-11-08" });
    expect(r).toEqual({ semCusto: true, pago: 99, retido: 0, devolver: 99 });
  });
  it("no 8º dia retém 30% e devolve 70%", () => {
    const r = calcularDesistencia({ pago: 99, adesao: "2026-11-01", hoje: "2026-11-09" });
    expect(r).toEqual({ semCusto: false, pago: 99, retido: 29.7, devolver: 69.3 });
  });
  it("quem não pagou nada não tem o que devolver", () => {
    expect(calcularDesistencia({ pago: 0, adesao: "2026-11-01", hoje: "2027-01-01" }).devolver).toBe(0);
  });
  it("respeita prazo e retenção configurados no grupo", () => {
    const r = calcularDesistencia({ pago: 200, adesao: "2026-11-01", hoje: "2026-11-20", diasSemCusto: 30, retencaoPct: 50 });
    expect(r.semCusto).toBe(true);
    const r2 = calcularDesistencia({ pago: 200, adesao: "2026-11-01", hoje: "2026-12-20", diasSemCusto: 30, retencaoPct: 50 });
    expect(r2.devolver).toBe(100);
  });
  it("centavos sempre fecham: retido + devolvido = pago", () => {
    const r = calcularDesistencia({ pago: 49.5, adesao: "2026-11-01", hoje: "2026-12-01" });
    expect(Math.round((r.retido + r.devolver) * 100)).toBe(4950);
  });
  it("recusa dados inválidos", () => {
    expect(() => calcularDesistencia({ pago: -1, adesao: "2026-11-01", hoje: "2026-11-02" })).toThrow();
    expect(() => calcularDesistencia({ pago: 10, adesao: "x", hoje: "2026-11-02" })).toThrow();
    expect(() => calcularDesistencia({ pago: 10, adesao: "2026-11-01", hoje: "2026-11-02", retencaoPct: 120 })).toThrow();
  });
});

describe("gerarRegulamento", () => {
  it("traz as regras combinadas", () => {
    const t = gerarRegulamento({
      nome: "Kimono · Turma 1", produto: "Kimono Progressive", valorProduto: 450, taxaPct: 10, valorTaxa: 45,
      valorTotal: 495, parcelas: 10, valorParcela: 49.5, diasSemCusto: 7, retencaoPct: 30,
    });
    expect(t).toMatch(/10 parcelas mensais/);
    expect(t).toMatch(/em até 7 dias corridos/);
    expect(t).toMatch(/retido 30%/);
    expect(t).toMatch(/não muda quando outro participante desiste/);
    expect(t).not.toMatch(/Asaas/i);
  });
  it("traz a regra do atraso, a apuração por fonte externa e a entrega", () => {
    const t = gerarRegulamento({
      nome: "G", produto: "Kimono", valorProduto: 450, taxaPct: 10, valorTaxa: 45,
      valorTotal: 495, parcelas: 10, valorParcela: 49.5, diasSemCusto: 7, retencaoPct: 30,
    });
    expect(t).toMatch(/Cota em atraso fica fora da lista/);
    expect(t).toMatch(/A administração não escolhe a cota/);
    expect(t).toMatch(/48.217 ÷ 7 deixa resto 1/);
    expect(t).toMatch(/não pode desistir com devolução/);
    expect(t).toMatch(/Loteria Federal/);
    expect(t).toMatch(/contemplada uma única vez/);
    expect(t).toMatch(/7\. Entrega\./);
  });
});

describe("cotaPelaRegra", () => {
  it("usa número oficial mod quantidade de aptas, contando da posição 0", () => {
    expect(cotaPelaRegra("48217", [3, 5, 8, 11, 12, 20, 21])).toEqual({ posicao: 1, cota: 5 });
    expect(cotaPelaRegra("14", [1, 2, 3, 4, 5, 6, 7])).toEqual({ posicao: 0, cota: 1 });
    expect(cotaPelaRegra("00013", [7, 9])).toEqual({ posicao: 1, cota: 9 });
  });
  it("com uma cota apta, ela é a contemplada", () => {
    expect(cotaPelaRegra("99999", ["única"])).toEqual({ posicao: 0, cota: "única" });
  });
  it("recusa número inválido e lista vazia", () => {
    expect(() => cotaPelaRegra("12a", [1])).toThrow();
    expect(() => cotaPelaRegra("", [1])).toThrow();
    expect(() => cotaPelaRegra("123", [])).toThrow();
  });
});
