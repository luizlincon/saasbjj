import { describe, expect, it } from "vitest";
import { fakeSupabase, gravou } from "@/test/fake-supabase";
import { aplicarReajuste } from "./reajuste.server";

const preco = { id: "pp1", plan_id: "p1", cycle: "mensal", months: 1, monthly_amount: 130, plans: { name: "Guerreiro" } };

function rodar(matriculas: Array<Record<string, unknown>>, pedido: { modo: "somar" | "percentual" | "definir"; quantia: number }) {
  const f = fakeSupabase({
    plan_prices: (m) => (m.includes("update") ? {} : { data: [preco] }),
    enrollments: (m) => (m.includes("update") ? {} : { data: matriculas }),
    plan_price_changes: {},
  });
  const resultado = aplicarReajuste({
    supabase: f.cliente,
    pedido: { planIds: null, ciclos: ["mensal"], ...pedido },
    aplicarAosAlunos: true,
    usuarioId: "u1",
  });
  return { ...f, resultado };
}

const mat = (id: string, valor: number) => ({ id, plan_id: "p1", cycle: "mensal", monthly_amount: valor });

describe("aplicarReajuste: cortesia (valor zero) não é reajustada", () => {
  it("modo 'definir' muda quem paga e deixa a cortesia em zero", async () => {
    const { chamadas, resultado } = rodar([mat("paga", 130), mat("cortesia", 0)], { modo: "definir", quantia: 140 });
    expect(await resultado).toEqual({ planos: 1, alunos: 1 });
    const atualizacoes = gravou(chamadas, "enrollments", "update").map((c) => c.args[0]);
    expect(atualizacoes).toEqual([{ monthly_amount: 140 }]);
  });

  it("modo 'somar' também não tira a isenção (0 + 10 viraria R$ 10)", async () => {
    const { chamadas, resultado } = rodar([mat("cortesia", 0)], { modo: "somar", quantia: 10 });
    expect(await resultado).toEqual({ planos: 1, alunos: 0 });
    expect(gravou(chamadas, "enrollments", "update")).toEqual([]);
  });

  it("quem paga recebe o reajuste normalmente", async () => {
    const { chamadas, resultado } = rodar([mat("a", 100), mat("b", 200)], { modo: "somar", quantia: 10 });
    expect(await resultado).toEqual({ planos: 1, alunos: 2 });
    expect(gravou(chamadas, "enrollments", "update").map((c) => c.args[0])).toEqual([{ monthly_amount: 110 }, { monthly_amount: 210 }]);
  });
});

describe("aplicarReajuste: desconto interno da matrícula acompanha o reajuste", () => {
  const comDesconto = { ...mat("d", 150), desconto_mensal: 50 }; // cheio 200

  it("percentual escala cobrado e desconto (o cheio continua igual ao preço do plano)", async () => {
    const { chamadas, resultado } = rodar([comDesconto, mat("sem", 100)], { modo: "percentual", quantia: 10 });
    await resultado;
    const up = gravou(chamadas, "enrollments", "update").map((c) => c.args[0]);
    expect(up).toContainEqual({ monthly_amount: 165, desconto_mensal: 55 });
    expect(up).toContainEqual({ monthly_amount: 110 });
  });
  it("somar mantém o desconto; definir remove (o cobrado vira o preço novo)", async () => {
    const somar = rodar([comDesconto], { modo: "somar", quantia: 10 });
    await somar.resultado;
    expect(gravou(somar.chamadas, "enrollments", "update").map((c) => c.args[0])).toEqual([{ monthly_amount: 160, desconto_mensal: 50 }]);
    const definir = rodar([comDesconto], { modo: "definir", quantia: 200 });
    await definir.resultado;
    expect(gravou(definir.chamadas, "enrollments", "update").map((c) => c.args[0])).toEqual([{ monthly_amount: 200, desconto_mensal: 0 }]);
  });
});
