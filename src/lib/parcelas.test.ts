import { describe, expect, it } from "vitest";
import { resumirParcelas } from "./parcelas";

const c = (id: string, due: string, status: string, description = "Mensalidade") => ({ id, amount: "110.00", due_date: due, status, description });

describe("resumirParcelas", () => {
  it("anual recém-matriculado: 12 em aberto, nenhuma vencida, taxa fora da contagem", () => {
    const lista = [c("t", "2026-11-11", "pago", "Taxa de matrícula FlowFight Academy"), ...Array.from({ length: 12 }, (_, i) => c(`m${i}`, `${i < 1 ? 2026 : 2027}-${String(((i + 11) % 12) + 1).padStart(2, "0")}-10`, "pendente"))];
    const r = resumirParcelas(lista, "2026-11-11");
    expect(r.total).toBe(12);
    expect(r.emAberto).toBe(12);
    expect(r.vencidas).toBe(0);
    expect(r.pagas).toBe(0);
    expect(r.proxima?.numero).toBe(1);
    expect(r.proxima?.vencimento).toBe("2026-12-10");
    expect(r.parcelado).toBe(true);
  });

  it("paga fica paga, vencida só depois da data ou do status", () => {
    const r = resumirParcelas([c("1", "2026-12-10", "pago"), c("2", "2027-01-10", "pendente"), c("3", "2027-02-10", "vencido")], "2027-01-20");
    expect(r.pagas).toBe(1);
    expect(r.vencidas).toBe(2);
    expect(r.proxima?.numero).toBe(2);
  });

  it("canceladas não contam e mensalidade única não é parcelada", () => {
    const r = resumirParcelas([c("1", "2026-12-10", "pendente"), c("2", "2027-01-10", "cancelado")], "2026-11-11");
    expect(r.total).toBe(1);
    expect(r.parcelado).toBe(false);
  });
});

import { situacaoDaCobranca } from "./parcelas";

describe("situacaoDaCobranca", () => {
  it("em aberto neutro, vencida vermelha, paga verde", () => {
    expect(situacaoDaCobranca("pendente", "2026-12-10", "2026-11-11")).toEqual({ label: "Em aberto", tone: "muted" });
    expect(situacaoDaCobranca("pendente", "2026-11-01", "2026-11-11").tone).toBe("danger");
    expect(situacaoDaCobranca("vencido", "2026-12-10", "2026-11-11").tone).toBe("danger");
    expect(situacaoDaCobranca("pago", "2026-11-01", "2026-11-11").tone).toBe("success");
  });
});
