import { describe, expect, it, vi } from "vitest";
import { fakeSupabase } from "@/test/fake-supabase";

vi.mock("@/integrations/supabase/client.server", () => ({ supabaseAdminBruto: {} }));

import { academiaDoPagamento } from "./academia-pagamento.server";

const achou = (id: string) => ({ data: { academia_id: id } });

describe("academiaDoPagamento", () => {
  it("referência loja:<id> acha a academia do pedido", async () => {
    const f = fakeSupabase({ loja_pedidos: achou("A") });
    expect(await academiaDoPagamento({ id: "pay1", externalReference: "loja:123" }, f.cliente as never)).toBe("A");
    expect(f.chamadas.find((c) => c.tabela === "loja_pedidos" && c.metodo === "eq")?.args).toEqual(["id", "123"]);
  });

  it("sem referência, acha pela cobrança do pagamento", async () => {
    const f = fakeSupabase({ charges: achou("B") });
    expect(await academiaDoPagamento({ id: "pay9" }, f.cliente as never)).toBe("B");
  });

  it("1º pagamento do Pix Automático: pela autorização", async () => {
    const f = fakeSupabase({ enrollments: achou("C") });
    expect(await academiaDoPagamento({ id: "p", pixAutomaticAuthorizationId: "auth1" }, f.cliente as never)).toBe("C");
  });

  it("PIX solto: pelo cliente do Asaas", async () => {
    const f = fakeSupabase({ asaas_customers: achou("D") });
    expect(await academiaDoPagamento({ id: "p", customer: "cus_1" }, f.cliente as never)).toBe("D");
  });

  it("pagamento de outro projeto da mesma conta: nenhuma", async () => {
    const f = fakeSupabase({});
    expect(await academiaDoPagamento({ id: "p", customer: "cus_x", externalReference: "outro:1" }, f.cliente as never)).toBeNull();
    expect(await academiaDoPagamento(null, f.cliente as never)).toBeNull();
  });
});

import { academiaDoAvisoYouDraw } from "./academia-pagamento.server";

describe("academiaDoAvisoYouDraw", () => {
  it("pela nossa referência loja:<uuid>", async () => {
    const f = fakeSupabase({ loja_pedidos: achou("A") });
    const corpo = JSON.stringify({ data: { order: { external_reference: "loja:123e4567-e89b-12d3-a456-426614174000", id: 9 } } });
    expect(await academiaDoAvisoYouDraw(corpo, f.cliente as never)).toBe("A");
    expect(f.chamadas.find((c) => c.metodo === "eq")?.args).toEqual(["id", "123e4567-e89b-12d3-a456-426614174000"]);
  });
  it("sem referência, pelo id do pedido na YouDraw; corpo ruim = nenhuma", async () => {
    const f = fakeSupabase({ loja_pedidos: achou("B") });
    expect(await academiaDoAvisoYouDraw(JSON.stringify({ data: { order: { id: 77 } } }), f.cliente as never)).toBe("B");
    expect(f.chamadas.find((c) => c.metodo === "eq")?.args).toEqual(["youdraw_pedido_id", "77"]);
    expect(await academiaDoAvisoYouDraw("não é json", f.cliente as never)).toBeNull();
    expect(await academiaDoAvisoYouDraw("{}", f.cliente as never)).toBeNull();
  });
});
