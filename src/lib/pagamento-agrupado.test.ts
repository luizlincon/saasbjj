import { describe, expect, it } from "vitest";
import { calcularGrupo, descricaoDoGrupo, validarSelecao, type CobrancaParaAgrupar } from "./pagamento-agrupado";

const CPF = "52998224725";
const c = (id: string, extra: Partial<CobrancaParaAgrupar> = {}): CobrancaParaAgrupar => ({
  id, amount: 100, due_date: "2026-12-10", status: "pendente", payment_method: "pix", pagadorCpf: CPF, ...extra,
});
const REGRA = { multa: 2, jurosMensal: 1 };

describe("validarSelecao", () => {
  it("duas cobranças de PIX do mesmo pagador: pode", () => expect(validarSelecao([c("a"), c("b")])).toEqual({ ok: true }));
  it("pagador com CPF formatado ou não é o mesmo", () => {
    expect(validarSelecao([c("a", { pagadorCpf: "529.982.247-25" }), c("b")]).ok).toBe(true);
  });
  it("uma só ou mais de 10", () => {
    expect(validarSelecao([c("a")])).toMatchObject({ ok: false, motivo: "poucas" });
    expect(validarSelecao(Array.from({ length: 11 }, (_, i) => c(String(i))))).toMatchObject({ ok: false, motivo: "muitas" });
  });
  it("repetida", () => expect(validarSelecao([c("a"), c("a")])).toMatchObject({ ok: false, motivo: "repetida" }));
  it("paga, cancelada ou estornada não entra", () => {
    for (const status of ["pago", "cancelado", "estornado"]) expect(validarSelecao([c("a"), c("b", { status })])).toMatchObject({ ok: false, motivo: "nao_esta_em_aberto" });
  });
  it("cartão não entra: tem débito próprio para cada aluno", () => {
    expect(validarSelecao([c("a"), c("b", { payment_method: "cartao_credito" })])).toMatchObject({ ok: false, motivo: "nao_e_pix" });
  });
  it("PIX Automático ativo não entra: o banco debita sozinho", () => {
    expect(validarSelecao([c("a"), c("b", { pixAutomaticoAtivo: true })])).toMatchObject({ ok: false, motivo: "debito_automatico" });
  });
  it("pagadores diferentes ou sem CPF: recusa", () => {
    expect(validarSelecao([c("a"), c("b", { pagadorCpf: "11144477735" })])).toMatchObject({ ok: false, motivo: "pagadores_diferentes" });
    expect(validarSelecao([c("a"), c("b", { pagadorCpf: null })])).toMatchObject({ ok: false, motivo: "sem_pagador" });
  });
});

describe("calcularGrupo", () => {
  it("em dia: 100 + 100 = 200, um único valor", () => {
    expect(calcularGrupo([c("a"), c("b")], "2026-12-10", REGRA)).toMatchObject({ total: 200, itens: [{ valor: 100 }, { valor: 100 }] });
  });
  it("antes do vencimento não cobra nada a mais", () => {
    expect(calcularGrupo([c("a"), c("b")], "2026-12-01", REGRA).total).toBe(200);
  });
  it("em atraso: multa de 2% + juros de 1% ao mês proporcionais aos dias, só na cobrança atrasada", () => {
    const g = calcularGrupo([c("a", { due_date: "2026-11-10" }), c("b")], "2026-12-10", REGRA); // a: 30 dias
    expect(g.itens[0]).toMatchObject({ valor: 103, acrescimo: 3, diasAtraso: 30 }); // 2,00 multa + 1,00 juros
    expect(g.itens[1]).toMatchObject({ valor: 100, acrescimo: 0 });
    expect(g.total).toBe(203);
  });
  it("centavos exatos", () => {
    expect(calcularGrupo([c("a", { amount: "0.1" }), c("b", { amount: 0.2 })], "2026-12-01", REGRA).total).toBe(0.3);
  });
});

describe("descricaoDoGrupo", () => {
  it("primeiros nomes, sem repetir", () => expect(descricaoDoGrupo(["Luiz Lincon", "Pedro Lincon", "Luiz Lincon"])).toBe("Mensalidades FlowFight Academy: Luiz + Pedro"));
});
