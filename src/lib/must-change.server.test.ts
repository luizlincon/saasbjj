import { describe, expect, it, vi } from "vitest";

vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdminBruto: {
    from: () => ({
      select: () => ({
        eq: () => ({
          maybeSingle: async () => ({ data: { must_change_password: true }, error: null }),
        }),
      }),
    }),
  },
}));

import { exigirSenhaTrocada, userIdDoBearer } from "./must-change.server";

const token = (sub: string) => `Bearer x.${Buffer.from(JSON.stringify({ sub })).toString("base64url")}.y`;

describe("must_change_password no servidor", () => {
  it("extrai o sub do Bearer e ignora lixo", () => {
    expect(userIdDoBearer(token("u1"))).toBe("u1");
    expect(userIdDoBearer("Bearer lixo")).toBeNull();
    expect(userIdDoBearer(null)).toBeNull();
  });
  it("bloqueia server function comum, libera confirmar troca e chamada pública", async () => {
    await expect(exigirSenhaTrocada(token("u1"), "algumaFn")).rejects.toThrow(/Troque sua senha/);
    await expect(exigirSenhaTrocada(token("u1"), "confirmarTrocaDeSenhaFn")).resolves.toBeUndefined();
    await expect(exigirSenhaTrocada(null, "algumaFn")).resolves.toBeUndefined();
  });
});
