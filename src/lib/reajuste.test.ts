import { describe, expect, it } from "vitest";
import { montarReajuste, novoValor, totalDoCiclo, type PrecoDoPlano } from "./reajuste";

describe("novoValor", () => {
  it("soma_10_reais", () => expect(novoValor(130, "somar", 10)).toBe(140));
  it("percentual", () => expect(novoValor(130, "percentual", 10)).toBe(143));
  it("percentual_arredonda_centavos", () => expect(novoValor(99.9, "percentual", 3)).toBe(102.9));
  it("define_o_valor", () => expect(novoValor(130, "definir", 150)).toBe(150));
  it("desconto_negativo_vale_ate_ficar_positivo", () => {
    expect(novoValor(130, "somar", -10)).toBe(120);
    expect(novoValor(130, "somar", -130)).toBeNull();
    expect(novoValor(130, "definir", 0)).toBeNull();
    expect(novoValor(130, "somar", Number.NaN)).toBeNull();
  });
});

const precos: PrecoDoPlano[] = [
  { priceId: "a1", planId: "A", planName: "Guerreiro", cycle: "mensal", months: 1, monthly: 130 },
  { priceId: "a2", planId: "A", planName: "Guerreiro", cycle: "semestral", months: 6, monthly: 120 },
  { priceId: "b1", planId: "B", planName: "Elite", cycle: "mensal", months: 1, monthly: 250 },
];
const alunos = new Map([["A:mensal", 4], ["B:mensal", 2]]);

describe("montarReajuste", () => {
  it("so_o_plano_e_o_ciclo_pedidos_com_a_contagem_de_alunos", () => {
    const r = montarReajuste(precos, alunos, { planIds: ["A"], ciclos: ["mensal"], modo: "somar", quantia: 10 });
    expect(r.itens).toEqual([
      { priceId: "a1", planId: "A", planName: "Guerreiro", cycle: "mensal", months: 1, de: 130, para: 140, alunos: 4 },
    ]);
  });
  it("todos_os_planos_e_ciclos", () => {
    const r = montarReajuste(precos, alunos, { planIds: null, ciclos: ["mensal", "semestral", "anual"], modo: "somar", quantia: 10 });
    expect(r.itens.map((i) => i.priceId)).toEqual(["a1", "a2", "b1"]);
    expect(r.itens.find((i) => i.priceId === "a2")?.alunos).toBe(0);
  });
  it("sem_mudanca_ou_valor_invalido_nao_entra", () => {
    expect(montarReajuste(precos, alunos, { planIds: ["A"], ciclos: ["mensal"], modo: "definir", quantia: 130 }).itens).toEqual([]);
    const r = montarReajuste(precos, alunos, { planIds: ["A"], ciclos: ["mensal"], modo: "somar", quantia: -200 });
    expect(r.itens).toEqual([]);
    expect(r.ignorados).toHaveLength(1);
  });
});

describe("totalDoCiclo", () => {
  it("mensal_vezes_meses", () => expect(totalDoCiclo(120, 6)).toBe(720));
});
