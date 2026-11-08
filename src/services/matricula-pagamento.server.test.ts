import { describe, expect, it } from "vitest";
import { fakeSupabase, gravou } from "@/test/fake-supabase";
import { consultarPagamentoMatricula, consultarPagamentoPorAutorizacao } from "./matricula-pagamento.server";

const ID = "pay_080225913252";

describe("consultarPagamentoMatricula", () => {
  it.each([
    ["pago", "pago"],
    ["pendente", "pendente"],
    ["vencido", "vencido"],
    ["cancelado", "cancelado"],
    ["estornado", "cancelado"],
  ])("cobranca_%s_vira_%s", async (statusDoBanco, esperado) => {
    const f = fakeSupabase({ charges: { data: { status: statusDoBanco } } });
    expect(await consultarPagamentoMatricula({ supabase: f.cliente, paymentId: ID })).toEqual({
      status: esperado,
    });
    expect(gravou(f.chamadas, "charges", "eq")[0]?.args).toEqual(["asaas_payment_id", ID]);
  });

  it("cobranca_que_nao_existe_e_desconhecida", async () => {
    const f = fakeSupabase({ charges: { data: null } });
    expect(await consultarPagamentoMatricula({ supabase: f.cliente, paymentId: ID })).toEqual({
      status: "desconhecido",
    });
  });

  it.each(["", "abc", "pay_", "pay_ com espaco", "pay_123; drop table", "x".repeat(200)])(
    "id_invalido_%j_nem_consulta_o_banco",
    async (paymentId) => {
      const f = fakeSupabase({ charges: { data: { status: "pago" } } });
      expect(await consultarPagamentoMatricula({ supabase: f.cliente, paymentId })).toEqual({
        status: "desconhecido",
      });
      expect(f.chamadas).toHaveLength(0);
    },
  );

  it("so_devolve_o_status_nunca_dados_da_cobranca", async () => {
    const f = fakeSupabase({
      charges: {
        data: { status: "pago", amount: 150, student_id: "s1", invoice_url: "https://x" },
      },
    });
    const r = await consultarPagamentoMatricula({ supabase: f.cliente, paymentId: ID });
    expect(Object.keys(r)).toEqual(["status"]);
  });

  it("erro_do_banco_e_lancado_para_a_tela_tentar_de_novo", async () => {
    const f = fakeSupabase({ charges: { error: { message: "db fora" } } });
    await expect(
      consultarPagamentoMatricula({ supabase: f.cliente, paymentId: ID }),
    ).rejects.toBeDefined();
  });
});

describe("consultarPagamentoPorAutorizacao (Pix Automático)", () => {
  it("devolve_a_situacao_da_primeira_cobranca_da_matricula", async () => {
    const f = fakeSupabase({ charges: { data: [{ status: "pago" }] } });
    expect(await consultarPagamentoPorAutorizacao({ supabase: f.cliente, authorizationId: "a33047b1-fb19-4b68" })).toEqual({
      status: "pago",
    });
    expect(gravou(f.chamadas, "charges", "eq")[0]?.args).toEqual([
      "enrollments.pix_automatic_authorization_id",
      "a33047b1-fb19-4b68",
    ]);
  });
  it("sem_cobranca_e_desconhecida", async () => {
    const f = fakeSupabase({ charges: { data: [] } });
    expect(await consultarPagamentoPorAutorizacao({ supabase: f.cliente, authorizationId: "a33047b1-fb19-4b68" })).toEqual({
      status: "desconhecido",
    });
  });
  it.each(["", "abc", "x y z w q r s t", "a;drop table x", "x".repeat(100)])("id_invalido_%j_nem_consulta_o_banco", async (authorizationId) => {
    const f = fakeSupabase({ charges: { data: [{ status: "pago" }] } });
    expect(await consultarPagamentoPorAutorizacao({ supabase: f.cliente, authorizationId })).toEqual({ status: "desconhecido" });
    expect(f.chamadas).toHaveLength(0);
  });
});
