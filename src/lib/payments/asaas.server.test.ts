import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
// P0: sem contexto de academia a chave global não é usada; aqui a chave vem da integração (mock).
vi.mock("@/services/integracoes.server", () => ({ chaveDoAsaas: async () => "chave-de-teste", splitDaComissao: async () => undefined }));
import { AsaasClient } from "./asaas.server";

const fetchFalso = vi.fn();

beforeEach(() => {
  vi.stubEnv("ASAAS_API_KEY", "chave-de-teste");
  fetchFalso.mockReset().mockResolvedValue({
    ok: true,
    json: async () => ({ deleted: true, id: "pay_1" }),
  });
  vi.stubGlobal("fetch", fetchFalso);
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("AsaasClient", () => {
  it("deletePayment_chama_DELETE_em_payments_id", async () => {
    const r = await AsaasClient.deletePayment("pay_1");
    expect(r).toEqual({ deleted: true, id: "pay_1" });
    const [url, init] = fetchFalso.mock.calls[0] as [string, RequestInit];
    expect(url).toMatch(/\/api\/v3\/payments\/pay_1$/);
    expect(init.method).toBe("DELETE");
  });

  it("toda_chamada_tem_tempo_limite_de_20s", async () => {
    const espiao = vi.spyOn(AbortSignal, "timeout");
    await AsaasClient.deletePayment("pay_1");
    expect(espiao).toHaveBeenCalledWith(20000);
    const init = fetchFalso.mock.calls[0]?.[1] as RequestInit;
    expect(init.signal).toBeInstanceOf(AbortSignal);
  });

  it("createPayment_tambem_tem_tempo_limite", async () => {
    await AsaasClient.createPayment({
      customer: "c",
      billingType: "PIX",
      value: 1,
      dueDate: "2026-11-10",
      description: "x",
      externalReference: "ref",
    });
    const init = fetchFalso.mock.calls[0]?.[1] as RequestInit;
    expect(init.signal).toBeInstanceOf(AbortSignal);
    expect(JSON.parse(String(init.body))).toMatchObject({ externalReference: "ref" });
  });

  it("resposta_de_erro_vira_excecao_com_o_status", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    fetchFalso.mockResolvedValueOnce({ ok: false, status: 404, json: async () => ({}) });
    await expect(AsaasClient.deletePayment("pay_x")).rejects.toThrow(/404/);
  });
});
