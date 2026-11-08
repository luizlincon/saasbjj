import { describe, expect, it } from "vitest";
import { calcularDashboard, type CotaDash } from "./dashboard";
import type { ParcelaLinha } from "./financeiro";

const HOJE = "2027-02-20";
const p = (number: number, due: string, status: ParcelaLinha["status"]): ParcelaLinha => ({
  number, due_date: due, status, amount: 49.5, paid_amount: status === "pago" ? 49.5 : null,
});

/** Cota com N parcelas pagas das 2 que já venceram (jan e fev) e mais 8 a vencer. */
function cota(i: number, pagas: 0 | 1 | 2, extra: Partial<CotaDash> = {}): CotaDash {
  const parcelas = [
    p(1, "2027-01-10", pagas >= 1 ? "pago" : "vencido"),
    p(2, "2027-02-10", pagas >= 2 ? "pago" : "vencido"),
    ...Array.from({ length: 8 }, (_, k) => p(k + 3, `2027-${String(k + 3).padStart(2, "0")}-10`, "pendente")),
  ];
  return {
    id: `m${i}`, studentId: `s${i}`, groupId: "g1", groupCode: "KIM-1", groupStatus: "ativo", unit: "Matriz",
    totalAmount: 495, feeAmount: 45, parcelas, entrega: "aguardando_contemplacao", ...extra,
  };
}

describe("calcularDashboard com 100 cotas", () => {
  // 60 em dia (2 pagas), 30 com 1 paga (1 atrasada), 10 sem pagar nada (2 atrasadas)
  const cotas = Array.from({ length: 100 }, (_, i) => cota(i + 1, i < 60 ? 2 : i < 90 ? 1 : 0));

  it("os 10 indicadores batem", () => {
    const r = calcularDashboard(cotas, { g1: 3 }, {}, HOJE);
    expect(r.gruposAtivos).toBe(1);
    expect(r.participantes).toBe(100);
    expect(r.cotas).toBe(100);
    expect(r.valorContratado).toBe(100 * 495);
    expect(r.totalRecebido).toBe(60 * 99 + 30 * 49.5);
    expect(r.totalEmAberto).toBe(100 * 8 * 49.5 + 30 * 49.5 + 10 * 99);
    expect(r.taxaAdministrativaContratada).toBe(100 * 45);
    expect(r.taxaAdministrativaRecebida).toBe(Math.round(((60 * 99 + 30 * 49.5) * 45) / 495 * 100) / 100);
    expect(r.contemplacoes).toBe(3);
    expect(r.entregas).toBe(0);
    expect(r.inadimplenciaValor).toBe(30 * 49.5 + 10 * 99);
    expect(r.cotasInadimplentes).toBe(40);
  });
  it("inadimplência % = vencido não pago ÷ tudo que já venceu", () => {
    const r = calcularDashboard(cotas, {}, {}, HOJE);
    const vencido = 30 * 49.5 + 10 * 99;
    const jaVenceu = vencido + 60 * 99 + 30 * 49.5;
    expect(r.inadimplenciaPct).toBe(Math.round((vencido / jaVenceu) * 1000) / 10);
  });
  it("filtro de situação: só atrasadas", () => {
    const r = calcularDashboard(cotas, {}, { situacao: "atrasado" }, HOJE);
    expect(r.cotas).toBe(40);
    expect(r.totalRecebido).toBe(30 * 49.5);
  });
  it("filtro de período pelo vencimento: só janeiro", () => {
    const r = calcularDashboard(cotas, {}, { de: "2027-01-01", ate: "2027-01-31" }, HOJE);
    expect(r.totalRecebido).toBe(90 * 49.5);
    expect(r.inadimplenciaValor).toBe(10 * 49.5);
  });
  it("filtro de grupo e de unidade", () => {
    const outras = [cota(200, 2, { groupId: "g2", unit: "Filial" }), cota(201, 2, { groupId: "g2", unit: "Filial", groupStatus: "em_formacao" })];
    const todas = [...cotas, ...outras];
    expect(calcularDashboard(todas, {}, { grupo: "g2" }, HOJE).cotas).toBe(2);
    expect(calcularDashboard(todas, {}, { unidade: "Filial" }, HOJE).gruposAtivos).toBe(1);
    expect(calcularDashboard(todas, {}, { unidade: "Matriz" }, HOJE).cotas).toBe(100);
    expect(calcularDashboard(todas, {}, { grupo: "g2" }, HOJE).gruposAtivos).toBe(1);
  });
  it("um aluno com 2 cotas conta 1 participante e 2 cotas", () => {
    const r = calcularDashboard([cota(1, 2), cota(2, 2, { studentId: "s1" })], {}, {}, HOJE);
    expect(r.participantes).toBe(1);
    expect(r.cotas).toBe(2);
  });
  it("entregas por etapa", () => {
    const r = calcularDashboard([cota(1, 2, { entrega: "entregue" }), cota(2, 2, { entrega: "liberado" }), cota(3, 2, { entrega: "entregue" })], {}, {}, HOJE);
    expect(r.entregas).toBe(2);
    expect(r.entregasPorEtapa.liberado).toBe(1);
  });
  it("sem cotas: tudo zero e inadimplência 0%", () => {
    const r = calcularDashboard([], {}, {}, HOJE);
    expect(r).toMatchObject({ cotas: 0, valorContratado: 0, inadimplenciaPct: 0, participantes: 0 });
  });
});
