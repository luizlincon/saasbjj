import { describe, expect, it, vi } from "vitest";
import { fakeSupabase, gravou } from "@/test/fake-supabase";
import { MARCA_QR_PIX_AUTOMATICO } from "@/lib/pix-automatico";
import { FormaPagamentoError, iniciarPixAutomatico, reprogramarCobrancasFuturas } from "./forma-pagamento.server";

const cobranca = (id: string, due: string, extra: Record<string, unknown> = {}) => ({
  id,
  amount: 110,
  due_date: due,
  status: "pendente",
  description: "Mensalidade",
  notes: null,
  product_id: null,
  asaas_payment_id: `pay_${id}`,
  payment_method: "pix",
  pix_qr_code: null,
  ...extra,
});

describe("reprogramarCobrancasFuturas", () => {
  it("retira só mensalidade em aberto, dentro do prazo e a partir da data; o resto fica", async () => {
    const { cliente, chamadas } = fakeSupabase({
      charges: (m) =>
        m.includes("delete")
          ? {}
          : {
              data: [
                cobranca("vencida", "2026-11-01", { status: "vencido" }),
                cobranca("proxima", "2026-11-13"),
                cobranca("taxa", "2026-12-10", { description: "Taxa de matrícula Progressive BJJ" }),
                cobranca("produto", "2026-12-10", { product_id: "p1" }),
                cobranca("marcada", "2026-12-10", { notes: `${MARCA_QR_PIX_AUTOMATICO}aut_1` }),
                cobranca("jan", "2027-01-10"),
                cobranca("fev", "2027-02-10"),
              ],
            },
    });
    const deletePayment = vi.fn().mockResolvedValue({});
    const r = await reprogramarCobrancasFuturas(cliente, { deletePayment }, "m1", "2026-11-15");
    expect(r.retiradas).toBe(2);
    expect(deletePayment.mock.calls.map((c) => c[0])).toEqual(["pay_jan", "pay_fev"]);
    expect(gravou(chamadas, "charges", "delete")).toHaveLength(2);
  });

  it("se a linha não pode sair do banco, a cobrança do Asaas fica intacta", async () => {
    const { cliente } = fakeSupabase({
      charges: (m) => (m.includes("delete") ? { error: { message: "fk" } } : { data: [cobranca("jan", "2027-01-10")] }),
    });
    const deletePayment = vi.fn();
    const r = await reprogramarCobrancasFuturas(cliente, { deletePayment }, "m1", "2026-11-15");
    expect(r.retiradas).toBe(0);
    expect(deletePayment).not.toHaveBeenCalled();
  });
});

describe("iniciarPixAutomatico", () => {
  const matricula = {
    id: "m1",
    status: "ativa",
    payment_method: "pix",
    cartao_id: null,
    pix_automatic_authorization_id: null,
    payer_guardian_id: null,
    monthly_amount: 110,
    due_day: 10,
    students: { full_name: "Aluno Teste", cpf: "12345678909", email: "a@b.com", phone: null, user_id: "u1" },
    guardians: null,
    cartoes_salvos: null,
  };
  const asaas = () => ({
    getOrCreateCustomer: vi.fn().mockResolvedValue({ id: "cus_1" }),
    createPixAutomaticAuthorization: vi.fn().mockResolvedValue({ id: "aut_1", payload: "copia-e-cola", encodedImage: "img", status: "CREATED" }),
    cancelPixAutomaticAuthorization: vi.fn().mockResolvedValue({}),
  });

  it("QR Code paga a próxima mensalidade em aberto, começa no mês seguinte e marca a cobrança", async () => {
    const { cliente, chamadas } = fakeSupabase({
      enrollments: { data: matricula },
      charges: { data: [cobranca("jan", "2027-01-10"), cobranca("dez", "2026-12-10"), cobranca("taxa", "2026-11-11", { description: "Taxa de matrícula" })] },
    });
    const a = asaas();
    const r = await iniciarPixAutomatico(cliente, { userId: "u1", matriculaId: "m1", asaas: a as never });
    expect(r).toEqual({ payload: "copia-e-cola", encodedImage: "img", valor: 110, vencimento: "2026-12-10" });
    const pedido = a.createPixAutomaticAuthorization.mock.calls[0]![0];
    expect(pedido.startDate).toBe("2027-01-10");
    expect(pedido.immediateQrCode.originalValue).toBe(110);
    expect(pedido.immediateQrCode.description.length).toBeLessThanOrEqual(37);
    expect(gravou(chamadas, "enrollments", "update")[0]!.args[0]).toMatchObject({ pix_automatic_authorization_id: "aut_1", pix_automatic_status: "aguardando", payment_method: "pix" });
    expect(gravou(chamadas, "charges", "update")[0]!.args[0]).toEqual({ notes: `${MARCA_QR_PIX_AUTOMATICO}aut_1` });
  });

  it("sem mensalidade em aberto não cria autorização", async () => {
    const { cliente } = fakeSupabase({ enrollments: { data: matricula }, charges: { data: [] } });
    const a = asaas();
    await expect(iniciarPixAutomatico(cliente, { userId: "u1", matriculaId: "m1", asaas: a as never })).rejects.toBeInstanceOf(FormaPagamentoError);
    expect(a.createPixAutomaticAuthorization).not.toHaveBeenCalled();
  });

  it("quem não é pagador nem administração não passa", async () => {
    const { cliente } = fakeSupabase({ enrollments: { data: matricula }, charges: { data: [cobranca("dez", "2026-12-10")] }, user_roles: { data: null } });
    const a = asaas();
    await expect(iniciarPixAutomatico(cliente, { userId: "outro", matriculaId: "m1", asaas: a as never })).rejects.toBeInstanceOf(FormaPagamentoError);
    expect(a.createPixAutomaticAuthorization).not.toHaveBeenCalled();
  });
});
