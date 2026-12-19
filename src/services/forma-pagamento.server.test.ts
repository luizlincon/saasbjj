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
                cobranca("taxa", "2026-12-10", { description: "Taxa de matrícula FlowFight Academy" }),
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

describe("pagarCobrancaComPix", () => {
  const matriculaCartao = {
    id: "m1",
    status: "ativa",
    payment_method: "cartao_credito",
    cartao_id: "c1",
    pix_automatic_authorization_id: null,
    payer_guardian_id: null,
    monthly_amount: 110,
    due_day: 10,
    students: { full_name: "Aluno Teste", cpf: "12345678909", email: "a@b.com", phone: null, user_id: "u1" },
    guardians: null,
    cartoes_salvos: { id: "c1", token: "tok", status: "recusado", remote_ip: "1.1.1.1" },
  };

  it("gera o PIX só desta cobrança, não mexe na matrícula e reativa o cartão para o mês seguinte", async () => {
    const { pagarCobrancaComPix } = await import("./forma-pagamento.server");
    const { cliente, chamadas } = fakeSupabase({
      charges: { data: { id: "ch1", status: "vencido", enrollment_id: "m1", asaas_payment_id: "pay_1", pix_copy_paste: null, pix_qr_code: null } },
      enrollments: { data: matriculaCartao },
    });
    const asaas = { updatePayment: vi.fn().mockResolvedValue({}), getPixQrCode: vi.fn().mockResolvedValue({ payload: "copia", encodedImage: "img" }) };
    const r = await pagarCobrancaComPix(cliente, { userId: "u1", chargeId: "ch1", asaas: asaas as never });
    expect(r).toEqual({ payload: "copia", encodedImage: "img" });
    expect(asaas.updatePayment).toHaveBeenCalledWith("pay_1", { billingType: "PIX" });
    expect(gravou(chamadas, "enrollments", "update")).toHaveLength(0);
    expect(gravou(chamadas, "cartoes_salvos", "update")[0]!.args[0]).toEqual({ status: "ativo", motivo_recusa: null });
  });

  it("cobrança já paga não gera PIX", async () => {
    const { pagarCobrancaComPix } = await import("./forma-pagamento.server");
    const { cliente } = fakeSupabase({
      charges: { data: { id: "ch1", status: "pago", enrollment_id: "m1", asaas_payment_id: "pay_1", pix_copy_paste: null, pix_qr_code: null } },
      enrollments: { data: matriculaCartao },
    });
    const asaas = { updatePayment: vi.fn(), getPixQrCode: vi.fn() };
    await expect(pagarCobrancaComPix(cliente, { userId: "u1", chargeId: "ch1", asaas: asaas as never })).rejects.toBeInstanceOf(FormaPagamentoError);
    expect(asaas.updatePayment).not.toHaveBeenCalled();
  });
});
