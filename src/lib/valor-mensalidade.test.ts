import { describe, expect, it } from "vitest";
import { MARCA_QR_PIX_AUTOMATICO } from "@/lib/pix-automatico";
import { motivoDeNaoMudar, planejarMudancaDeValor, problemaDoValor, registroDeValor, ValorMensalidadeError, type MensalidadeParaValor } from "./valor-mensalidade";

const TAXA = "Taxa de matrícula";
const m = (id: string, due: string, extra: Partial<MensalidadeParaValor> = {}): MensalidadeParaValor => ({ id, due_date: due, status: "pendente", amount: 130, description: "Mensalidade", ...extra });
const dez = m("dez", "2026-12-05");
const jan = m("jan", "2027-01-05");
const fev = m("fev", "2027-02-05");

describe("problemaDoValor", () => {
  it("aceita valores comuns e recusa o que não serve", () => {
    expect(problemaDoValor(90)).toBeNull();
    expect(problemaDoValor(5)).toBeNull();
    expect(problemaDoValor(4.99)).toMatch(/menor que/);
    expect(problemaDoValor(0)).toMatch(/menor que/);
    expect(problemaDoValor(-10)).toMatch(/menor que/);
    expect(problemaDoValor(Number.NaN)).toMatch(/Informe/);
    expect(problemaDoValor(Number.POSITIVE_INFINITY)).toMatch(/Informe/);
    expect(problemaDoValor(100.001)).toMatch(/duas casas/);
    expect(problemaDoValor(100001)).toMatch(/acima/);
  });
});

describe("planejarMudancaDeValor", () => {
  const base = { irmas: [dez, jan, fev], prefixoTaxa: TAXA };

  it("só esta: um alvo, matrícula intacta", () => {
    const p = planejarMudancaDeValor({ ...base, cobranca: dez, novoValor: 90, escopo: "so_esta" });
    expect(p.alvos).toEqual([{ id: "dez", due_date: "2026-12-05", de: 130, para: 90 }]);
    expect(p.atualizaMatricula).toBe(false);
  });

  it("esta e futuras: a escolhida e as seguintes, em ordem, e a matrícula muda", () => {
    const p = planejarMudancaDeValor({ ...base, irmas: [fev, dez, jan], cobranca: dez, novoValor: 90, escopo: "esta_e_futuras" });
    expect(p.alvos.map((a) => a.id)).toEqual(["dez", "jan", "fev"]);
    expect(p.atualizaMatricula).toBe(true);
  });

  it("nunca mexe em mensalidade ANTERIOR à escolhida", () => {
    const p = planejarMudancaDeValor({ ...base, cobranca: jan, novoValor: 90, escopo: "esta_e_futuras" });
    expect(p.alvos.map((a) => a.id)).toEqual(["jan", "fev"]);
  });

  it("pula as futuras que não podem mudar, com o motivo", () => {
    const p = planejarMudancaDeValor({
      ...base,
      irmas: [dez, m("jan", "2027-01-05", { em_grupo: true }), m("fev", "2027-02-05", { notes: `${MARCA_QR_PIX_AUTOMATICO} x` })],
      cobranca: dez,
      novoValor: 90,
      escopo: "esta_e_futuras",
    });
    expect(p.alvos.map((a) => a.id)).toEqual(["dez"]);
    expect(p.puladas.map((x) => x.id)).toEqual(["jan", "fev"]);
  });

  it("ignora taxa de matrícula, produto, paga e cancelada nas futuras (sem nem listar)", () => {
    const p = planejarMudancaDeValor({
      ...base,
      irmas: [dez, m("t", "2027-01-01", { description: `${TAXA} - x` }), m("p", "2027-01-02", { product_id: "p1" }), m("pg", "2027-01-03", { status: "pago" }), m("cn", "2027-01-04", { status: "cancelado" })],
      cobranca: dez,
      novoValor: 90,
      escopo: "esta_e_futuras",
    });
    expect(p.alvos.map((a) => a.id)).toEqual(["dez"]);
    expect(p.puladas).toEqual([]);
  });

  it("o que já está no valor novo é ignorado (repetir o pedido é seguro)", () => {
    const p = planejarMudancaDeValor({ ...base, irmas: [dez, m("jan", "2027-01-05", { amount: 90 }), fev], cobranca: dez, novoValor: 90, escopo: "esta_e_futuras" });
    expect(p.alvos.map((a) => a.id)).toEqual(["dez", "fev"]);
  });

  it("recusa a escolhida que não pode mudar", () => {
    expect(() => planejarMudancaDeValor({ ...base, cobranca: m("x", "2026-12-05", { status: "pago" }), novoValor: 90, escopo: "so_esta" })).toThrow(ValorMensalidadeError);
    expect(() => planejarMudancaDeValor({ ...base, cobranca: m("x", "2026-12-05", { description: `${TAXA} - x` }), novoValor: 90, escopo: "so_esta" })).toThrow(/taxa/);
    expect(() => planejarMudancaDeValor({ ...base, cobranca: m("x", "2026-12-05", { em_grupo: true }), novoValor: 90, escopo: "esta_e_futuras" })).toThrow(/PIX único/);
  });

  it("recusa valor inválido e 'só esta' sem mensalidade", () => {
    expect(() => planejarMudancaDeValor({ ...base, cobranca: dez, novoValor: 2, escopo: "so_esta" })).toThrow(/menor/);
    expect(() => planejarMudancaDeValor({ ...base, cobranca: null, novoValor: 90, escopo: "so_esta" })).toThrow(/Não há/);
  });

  it("sem mensalidade em aberto, 'todas as próximas' só muda a matrícula", () => {
    const p = planejarMudancaDeValor({ irmas: [], prefixoTaxa: TAXA, cobranca: null, novoValor: 90, escopo: "esta_e_futuras" });
    expect(p).toEqual({ alvos: [], puladas: [], atualizaMatricula: true });
  });
});

describe("motivoDeNaoMudar / registroDeValor", () => {
  it("vencida ainda pode (é a escolhida pelo admin)", () => {
    expect(motivoDeNaoMudar(m("v", "2026-11-05", { status: "vencido" }), TAXA)).toBeNull();
  });
  it("registro de histórico", () => {
    expect(registroDeValor(130, 90, "2026-12-08", "abcdef12-0000")).toBe("Valor alterado de R$ 130,00 para R$ 90,00 em 08/12/2026 (admin abcdef12)");
  });
});
