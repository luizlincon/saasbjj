import { describe, expect, it, vi } from "vitest";
import { fakeSupabase, gravou } from "@/test/fake-supabase";
import { baixarCobrancaManual } from "./baixa-manual.server";

const entrada = { chargeId: "c1", forma: "pix" as const, pagoEm: "2026-11-05", usuarioId: "u1" };

function montar(charge: Record<string, unknown> | null) {
  const { cliente, chamadas } = fakeSupabase({ charges: { data: charge } });
  const asaas = { receiveInCash: vi.fn().mockResolvedValue({}) };
  const ativar = vi.fn().mockResolvedValue(undefined);
  return { cliente, chamadas, asaas, ativar };
}

describe("baixarCobrancaManual", () => {
  it("baixa_no_asaas_grava_a_forma_do_mes_e_ativa", async () => {
    const t = montar({ id: "c1", amount: 130, status: "vencido", asaas_payment_id: "pay_1" });
    await baixarCobrancaManual(entrada, { supabase: t.cliente, asaas: t.asaas, ativar: t.ativar });
    expect(t.asaas.receiveInCash).toHaveBeenCalledWith("pay_1", {
      paymentDate: "2026-11-05",
      value: 130,
      notifyCustomer: false,
    });
    const updates = gravou(t.chamadas, "charges", "update");
    expect(updates[0]?.args[0]).toMatchObject({ payment_method: "pix" });
    expect(t.ativar).toHaveBeenCalledWith("c1");
  });

  it("cobranca_sem_vinculo_no_asaas_tambem_pode_ser_baixada", async () => {
    const t = montar({ id: "c1", amount: 130, status: "pendente", asaas_payment_id: null });
    await baixarCobrancaManual(entrada, { supabase: t.cliente, asaas: t.asaas, ativar: t.ativar });
    expect(t.asaas.receiveInCash).not.toHaveBeenCalled();
    expect(t.ativar).toHaveBeenCalled();
  });

  it.each(["pago", "cancelado", "estornado"])("recusa_cobranca_%s", async (status) => {
    const t = montar({ id: "c1", amount: 1, status, asaas_payment_id: null });
    await expect(
      baixarCobrancaManual(entrada, { supabase: t.cliente, asaas: t.asaas, ativar: t.ativar }),
    ).rejects.toThrow();
    expect(t.ativar).not.toHaveBeenCalled();
  });

  it("se_o_asaas_falhar_nada_e_marcado_como_pago", async () => {
    const t = montar({ id: "c1", amount: 130, status: "pendente", asaas_payment_id: "pay_1" });
    t.asaas.receiveInCash.mockRejectedValue(new Error("fora do ar"));
    await expect(
      baixarCobrancaManual(entrada, { supabase: t.cliente, asaas: t.asaas, ativar: t.ativar }),
    ).rejects.toThrow(/Falha ao encerrar a cobrança/);
    expect(t.ativar).not.toHaveBeenCalled();
    expect(gravou(t.chamadas, "charges", "update")).toHaveLength(0);
  });
});
