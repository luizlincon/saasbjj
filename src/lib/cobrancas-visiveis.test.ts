import { describe, expect, it } from "vitest";
import { semCanceladasSubstituidas } from "./cobrancas-visiveis";

const c = (status: string, due: string, extra: Record<string, unknown> = {}) => ({ status, due_date: due, enrollment_id: "e1", product_id: null, ...extra });

describe("semCanceladasSubstituidas", () => {
  it("esconde_a_cancelada_que_tem_substituta_no_mesmo_vencimento", () => {
    const r = semCanceladasSubstituidas([c("cancelado", "2027-01-10"), c("pendente", "2027-01-10")]);
    expect(r).toEqual([c("pendente", "2027-01-10")]);
  });

  it("mantem_a_cancelada_sem_substituta_como_historico", () => {
    const r = semCanceladasSubstituidas([c("cancelado", "2027-05-10"), c("pendente", "2027-01-10")]);
    expect(r).toHaveLength(2);
  });

  it("substituta_paga_tambem_conta", () => {
    expect(semCanceladasSubstituidas([c("cancelado", "2026-12-10"), c("pago", "2026-12-10")])).toHaveLength(1);
  });

  it("nao_mistura_matriculas_nem_produtos", () => {
    const r = semCanceladasSubstituidas([
      c("cancelado", "2027-01-10"),
      c("pendente", "2027-01-10", { enrollment_id: "e2" }),
      c("cancelado", "2027-02-10", { product_id: "p1" }),
      c("pendente", "2027-02-10", { product_id: "p1" }),
    ]);
    expect(r).toHaveLength(4);
  });

  it("duas_canceladas_do_mesmo_vencimento_sem_ativa_ficam", () => {
    expect(semCanceladasSubstituidas([c("cancelado", "2027-01-10"), c("cancelado", "2027-01-10")])).toHaveLength(2);
  });
});
