import { describe, expect, it } from "vitest";
import { diaDoPagamento, pagamentosFeitos, rotuloForma, valorPago, type PagamentoFeito } from "./pagamentos-feitos";

const c = (extra: Partial<PagamentoFeito> = {}): PagamentoFeito => ({
  id: "c1",
  student_id: "a1",
  amount: 150,
  paid_amount: null,
  paid_at: "2026-12-04T15:00:00Z",
  due_date: "2026-12-10",
  description: "Mensalidade",
  payment_method: "pix",
  invoice_url: null,
  status: "pago",
  ...extra,
});

describe("pagamentosFeitos", () => {
  it("só as pagas, da mais recente para a mais antiga", () => {
    const lista = pagamentosFeitos([
      c({ id: "velha", paid_at: "2026-10-05T12:00:00Z" }),
      c({ id: "aberta", status: "pendente" }),
      c({ id: "estornada", status: "estornado" }),
      c({ id: "nova", paid_at: "2026-12-04T12:00:00Z" }),
      c({ id: "cancelada", status: "cancelado" }),
    ]);
    expect(lista.map((x) => x.id)).toEqual(["nova", "velha"]);
  });
  it("lista vazia", () => expect(pagamentosFeitos([])).toEqual([]));
});

describe("valorPago", () => {
  it("usa o valor recebido quando existe, senão o da cobrança", () => {
    expect(valorPago(c({ paid_amount: 148.5 }))).toBe(148.5);
    expect(valorPago(c({ paid_amount: null }))).toBe(150);
    expect(valorPago(c({ amount: "99.9", paid_amount: null }))).toBe(99.9);
  });
  it("valor corrompido não vira NaN", () => expect(valorPago(c({ amount: "x" as never }))).toBe(0));
});

describe("diaDoPagamento", () => {
  it("usa o dia em Brasília (pagou às 01h UTC = noite anterior em Brasília)", () => {
    expect(diaDoPagamento({ paid_at: "2026-12-05T01:30:00Z", due_date: "2026-12-10" })).toBe("2026-12-04");
  });
  it("sem data de pagamento (baixa antiga) ou data inválida: o vencimento", () => {
    expect(diaDoPagamento({ paid_at: null, due_date: "2026-12-10" })).toBe("2026-12-10");
    expect(diaDoPagamento({ paid_at: "nao-data", due_date: "2026-12-10" })).toBe("2026-12-10");
  });
});

describe("rotuloForma", () => {
  it("rotula PIX e cartão; o resto vira 'Pagamento'", () => {
    expect(rotuloForma("pix")).toBe("PIX");
    expect(rotuloForma("cartao_credito")).toBe("Cartão de crédito");
    expect(rotuloForma("dinheiro")).toBe("Dinheiro");
    expect(rotuloForma("debito")).toBe("Débito");
    expect(rotuloForma("transferencia")).toBe("Transferência");
    expect(rotuloForma(null)).toBe("Pagamento");
    expect(rotuloForma("boleto")).toBe("Pagamento");
  });
});
