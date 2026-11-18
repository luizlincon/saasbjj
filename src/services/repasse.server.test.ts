import { describe, expect, it, vi } from "vitest";
import { fakeSupabase, gravou } from "@/test/fake-supabase";
import { executarRepasse, registrarRecebimento, responderValidacaoSaque, type AsaasRepasse } from "./repasse.server";
import type { ConfigRepasse } from "@/lib/repasse";

const config: ConfigRepasse = { ligado: true, chave: "pixprogressivect@gmail.com", tipo: "EMAIL" };

function montar(opcoes: { existente?: unknown; linhas?: number[] } = {}) {
  return fakeSupabase({
    repasses: (m) => {
      if (m.includes("insert")) return { data: { id: "r1" } };
      if (m.includes("maybeSingle")) return { data: opcoes.existente ?? null };
      if (m.includes("limit")) return { data: [] };
      return { data: [{ id: "r1" }] };
    },
    repasse_recebimentos: { data: (opcoes.linhas ?? [100.1, 50.2]).map((v) => ({ valor_liquido: v })) },
  });
}
const asaasOk = (): AsaasRepasse => ({
  saldo: vi.fn(async () => 500),
  transferirPix: vi.fn(async () => ({ id: "t1" })),
  buscarTransferencia: vi.fn(async () => ({ id: "t1", status: "DONE" })),
});

describe("executarRepasse", () => {
  it("desligado não faz nada", async () => {
    const { cliente } = montar();
    const asaas = asaasOk();
    const r = await executarRepasse({ admin: cliente, asaas, config: { ...config, ligado: false }, hojeISO: "2026-11-06", minutos: 600 });
    expect(r.fase).toBe("desligado");
    expect(asaas.transferirPix).not.toHaveBeenCalled();
  });

  it("fora do dia de repasse não transfere", async () => {
    const { cliente } = montar();
    const asaas = asaasOk();
    expect((await executarRepasse({ admin: cliente, asaas, config, hojeISO: "2026-11-03", minutos: 600 })).fase).toBe("fora_da_data");
    expect(asaas.transferirPix).not.toHaveBeenCalled();
  });

  it("no dia 6 transfere a soma do livro-caixa para a chave configurada", async () => {
    const { cliente, chamadas } = montar();
    const asaas = asaasOk();
    const r = await executarRepasse({ admin: cliente, asaas, config, hojeISO: "2026-11-06", minutos: 600 });
    expect(r).toMatchObject({ fase: "enviado", valor: 150.3 });
    expect(asaas.transferirPix).toHaveBeenCalledWith(expect.objectContaining({ value: 150.3, pixAddressKey: "pixprogressivect@gmail.com", pixAddressKeyType: "EMAIL", externalReference: "r1" }));
    // reservou só o que não tinha repasse nem estorno
    const reserva = gravou(chamadas, "repasse_recebimentos", "update")[0]!;
    expect(reserva.args[0]).toEqual({ repasse_id: "r1" });
    expect(gravou(chamadas, "repasse_recebimentos", "eq").some((c) => c.args[0] === "estornado" && c.args[1] === false)).toBe(true);
  });

  it("repasse do dia já feito não repete", async () => {
    const { cliente } = montar({ existente: { id: "r1", status: "enviado", tentativas: 1 } });
    const asaas = asaasOk();
    expect((await executarRepasse({ admin: cliente, asaas, config, hojeISO: "2026-11-06", minutos: 600 })).fase).toBe("ja_feito");
    expect(asaas.transferirPix).not.toHaveBeenCalled();
  });

  it("falha do Asaas devolve o dinheiro ao livro-caixa", async () => {
    const { cliente, chamadas } = montar();
    const asaas = asaasOk();
    asaas.transferirPix = vi.fn(async () => {
      throw new Error("Asaas API error: 403");
    });
    const r = await executarRepasse({ admin: cliente, asaas, config, hojeISO: "2026-11-06", minutos: 600 });
    expect(r.fase).toBe("falhou");
    expect(gravou(chamadas, "repasse_recebimentos", "update").some((c) => (c.args[0] as { repasse_id: unknown }).repasse_id === null)).toBe(true);
  });

  it("saldo menor que o repasse não transfere", async () => {
    const { cliente } = montar();
    const asaas = asaasOk();
    asaas.saldo = vi.fn(async () => 10);
    expect((await executarRepasse({ admin: cliente, asaas, config, hojeISO: "2026-11-06", minutos: 600 })).fase).toBe("falhou");
    expect(asaas.transferirPix).not.toHaveBeenCalled();
  });

  it("sem nada a repassar não transfere", async () => {
    const { cliente } = montar({ linhas: [] });
    const asaas = asaasOk();
    expect((await executarRepasse({ admin: cliente, asaas, config, hojeISO: "2026-11-06", minutos: 600 })).fase).toBe("sem_valor");
    expect(asaas.transferirPix).not.toHaveBeenCalled();
  });
});

describe("registrarRecebimento", () => {
  it("anota o líquido e ignora baixa manual", async () => {
    const { cliente, chamadas } = fakeSupabase({ repasse_recebimentos: {} });
    await registrarRecebimento(cliente, { id: "pay_1", status: "RECEIVED", value: 100, netValue: 98.01, billingType: "PIX", paymentDate: "2026-11-05" }, "2026-11-06");
    await registrarRecebimento(cliente, { id: "pay_2", status: "RECEIVED_IN_CASH", value: 100 }, "2026-11-06");
    const grav = gravou(chamadas, "repasse_recebimentos", "upsert");
    expect(grav).toHaveLength(1);
    expect(grav[0]!.args[0]).toMatchObject({ asaas_payment_id: "pay_1", valor_liquido: 98.01 });
  });
  it("erro do banco não derruba", async () => {
    const { cliente } = fakeSupabase({ repasse_recebimentos: { error: { message: "tabela inexistente" } } });
    await expect(registrarRecebimento(cliente, { id: "pay_1", status: "RECEIVED", value: 100 }, "2026-11-06")).resolves.toBeUndefined();
  });
});

describe("responderValidacaoSaque", () => {
  const ref = "11111111-1111-1111-1111-111111111111";
  const pedido = { type: "TRANSFER", transfer: { id: "t1", value: 150.3, externalReference: ref } };
  it("aprova o repasse conhecido", async () => {
    const { cliente } = fakeSupabase({
      repasses: { data: { id: ref, valor: 150.3, status: "em_andamento" } },
      repasse_recebimentos: { data: [{ valor_liquido: 100.1 }, { valor_liquido: 50.2 }] },
    });
    expect(await responderValidacaoSaque(cliente, pedido, config)).toEqual({ status: "APPROVED" });
  });
  it("recusa referência desconhecida ou fora do padrão", async () => {
    const { cliente } = fakeSupabase({ repasses: { data: null }, repasse_recebimentos: { data: [] } });
    expect((await responderValidacaoSaque(cliente, pedido, config)).status).toBe("REFUSED");
    expect((await responderValidacaoSaque(cliente, { ...pedido, transfer: { ...pedido.transfer, externalReference: "x" } }, config)).status).toBe("REFUSED");
  });
  it("recusa quando o livro-caixa não fecha com o valor", async () => {
    const { cliente } = fakeSupabase({
      repasses: { data: { id: ref, valor: 150.3, status: "em_andamento" } },
      repasse_recebimentos: { data: [{ valor_liquido: 10 }] },
    });
    expect((await responderValidacaoSaque(cliente, pedido, config)).status).toBe("REFUSED");
  });
});
