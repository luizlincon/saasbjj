import { describe, expect, it } from "vitest";
import {
  deveCobrarAgora,
  ehReferenciaConsorcio,
  formaDoAsaas,
  motivoDeNaoContemplar,
  montarParcelas,
  referenciaAsaas,
  resumoDoGrupo,
  situacaoDaCota,
  type ParcelaLinha,
} from "./financeiro";

const grupo = { productAmount: 450, feePct: 10, parcelas: 10, startDate: "2026-12-01", dueDay: 10 };

describe("montarParcelas", () => {
  it("10 parcelas de R$ 49,50 somando R$ 495,00", () => {
    const p = montarParcelas({ ...grupo, joinedAt: "2026-11-20" });
    expect(p).toHaveLength(10);
    expect(p.every((x) => x.amount === 49.5)).toBe(true);
    expect(p.reduce((t, x) => t + Math.round(x.amount * 100), 0)).toBe(49500);
    expect(p[0]).toEqual({ number: 1, due_date: "2026-12-10", amount: 49.5 });
    expect(p[9]!.due_date).toBe("2027-09-10");
  });
  it("quem entra depois do início começa no mês da adesão, nunca antes dela", () => {
    const p = montarParcelas({ ...grupo, joinedAt: "2027-02-15" });
    expect(p[0]!.due_date).toBe("2027-03-10");
    expect(p.every((x) => x.due_date >= "2027-02-15")).toBe(true);
  });
  it("centavos que sobram vão na última parcela e a soma fecha", () => {
    const p = montarParcelas({ ...grupo, productAmount: 100, feePct: 10, parcelas: 3, joinedAt: "2026-12-01" });
    expect(p.map((x) => x.amount)).toEqual([36.66, 36.66, 36.68]);
    expect(p.reduce((t, x) => t + Math.round(x.amount * 100), 0)).toBe(11000);
  });
});

const parc = (number: number, due_date: string, status: ParcelaLinha["status"], amount = 49.5): ParcelaLinha => ({
  number, due_date, status, amount, paid_amount: status === "pago" ? amount : null,
});

describe("situacaoDaCota", () => {
  const hoje = "2027-02-20";
  it("em dia: pagou o que venceu", () => {
    const s = situacaoDaCota([parc(1, "2027-01-10", "pago"), parc(2, "2027-02-10", "pago"), parc(3, "2027-03-10", "pendente")], hoje);
    expect(s).toMatchObject({ situacao: "em_dia", pagas: 2, emAberto: 1, vencidas: 0, valorPago: 99, valorEmAberto: 49.5, proximoVencimento: "2027-03-10" });
  });
  it("atrasada: parcela aberta com vencimento passado, com dias de atraso", () => {
    const s = situacaoDaCota([parc(1, "2027-01-10", "pago"), parc(2, "2027-02-10", "vencido"), parc(3, "2027-03-10", "pendente")], hoje);
    expect(s).toMatchObject({ situacao: "atrasado", vencidas: 1, valorVencido: 49.5, diasDeAtraso: 10 });
  });
  it("vence hoje ainda não é atraso", () => {
    expect(situacaoDaCota([parc(1, hoje, "pendente")], hoje).situacao).toBe("em_dia");
  });
  it("quitado: tudo pago; cancelada não conta", () => {
    expect(situacaoDaCota([parc(1, "2027-01-10", "pago"), parc(2, "2027-02-10", "cancelado")], hoje).situacao).toBe("quitado");
  });
  it("sem parcelas", () => {
    expect(situacaoDaCota([], hoje).situacao).toBe("sem_parcelas");
    expect(situacaoDaCota([parc(1, "2027-01-10", "cancelado")], hoje).situacao).toBe("sem_parcelas");
  });
});

describe("resumoDoGrupo com 100 cotas", () => {
  it("soma arrecadado, a receber e atraso sem erro de centavos", () => {
    const hoje = "2027-02-20";
    const cotas = Array.from({ length: 100 }, (_, i) => {
      const n = i + 1;
      // 60 cotas pagaram 2 de 2 vencidas; 30 pagaram só a 1ª (a 2ª atrasada); 10 não pagaram nada (2 atrasadas)
      const pagas = n <= 60 ? 2 : n <= 90 ? 1 : 0;
      const lista: ParcelaLinha[] = [
        parc(1, "2027-01-10", pagas >= 1 ? "pago" : "vencido"),
        parc(2, "2027-02-10", pagas >= 2 ? "pago" : "vencido"),
        ...Array.from({ length: 8 }, (_, k) => parc(k + 3, `2027-${String(k + 3).padStart(2, "0")}-10`.replace("2027-10", "2027-10"), "pendente")),
      ];
      return situacaoDaCota(lista, hoje);
    });
    const r = resumoDoGrupo(cotas);
    expect(r.cotas).toBe(100);
    expect(r.atrasadas).toBe(40);
    expect(r.emDia).toBe(60);
    expect(r.arrecadado).toBe(60 * 99 + 30 * 49.5);
    expect(r.emAtraso).toBe(30 * 49.5 + 10 * 99);
    expect(r.previsto).toBe(100 * 495);
  });
});

describe("referência e janela de cobrança", () => {
  it("referência do Asaas identifica o consórcio e não confunde com mensalidade", () => {
    expect(referenciaAsaas("abc")).toBe("consorcio:abc");
    expect(ehReferenciaConsorcio("consorcio:abc")).toBe(true);
    expect(ehReferenciaConsorcio("8a1b2c3d-4e5f:2026-12-10")).toBe(false);
    expect(ehReferenciaConsorcio(null)).toBe(false);
  });
  it("cobra no Asaas a partir de 10 dias antes e nunca depois do vencimento", () => {
    expect(deveCobrarAgora("2027-03-10", "2027-02-28")).toBe(true);
    expect(deveCobrarAgora("2027-03-10", "2027-02-27")).toBe(false);
    expect(deveCobrarAgora("2027-03-10", "2027-02-27", 12)).toBe(true);
    expect(deveCobrarAgora("2027-03-10", "2027-03-10")).toBe(true);
    expect(deveCobrarAgora("2027-03-10", "2027-03-11")).toBe(false);
  });
  it("forma do lançamento", () => {
    expect(formaDoAsaas("PIX")).toBe("pix");
    expect(formaDoAsaas("BOLETO")).toBe("boleto");
    expect(formaDoAsaas("CREDIT_CARD")).toBe("cartao");
    expect(formaDoAsaas(null)).toBe("pix");
  });
});

describe("motivoDeNaoContemplar", () => {
  const hoje = "2027-02-20";
  it("atrasado não é contemplado", () => {
    const s = situacaoDaCota([parc(1, "2027-02-10", "vencido"), parc(2, "2027-03-10", "pendente")], hoje);
    expect(motivoDeNaoContemplar(s)).toMatch(/em atraso [(]1 parcela/);
  });
  it("sem parcelas não é contemplado", () => {
    expect(motivoDeNaoContemplar(situacaoDaCota([], hoje))).toMatch(/sem parcelas/);
  });
  it("em dia e quitado podem", () => {
    expect(motivoDeNaoContemplar(situacaoDaCota([parc(1, "2027-02-10", "pago"), parc(2, "2027-03-10", "pendente")], hoje))).toBeNull();
    expect(motivoDeNaoContemplar(situacaoDaCota([parc(1, "2027-02-10", "pago")], hoje))).toBeNull();
  });
  it("vence hoje ainda é em dia", () => {
    expect(motivoDeNaoContemplar(situacaoDaCota([parc(1, hoje, "pendente")], hoje))).toBeNull();
  });
});
