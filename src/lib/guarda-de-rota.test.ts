import { beforeEach, describe, expect, it, vi } from "vitest";

const getUser = vi.fn();
const maybeSingle = vi.fn();
let aoMudarSessao: ((evento: string) => void) | null = null;
const from = vi.fn(() => ({ select: () => ({ eq: () => ({ in: () => ({ limit: () => ({ maybeSingle }) }) }) }) }));

vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    auth: {
      getUser: (...a: unknown[]) => getUser(...a),
      onAuthStateChange: (cb: (e: string) => void) => {
        aoMudarSessao = cb;
        return { data: { subscription: { unsubscribe() {} } } };
      },
    },
    from: (...a: unknown[]) => (from as any)(...a),
  },
}));

const carregar = async () => {
  vi.resetModules();
  return import("./guarda-de-rota");
};

beforeEach(() => {
  getUser.mockReset();
  maybeSingle.mockReset();
  from.mockClear();
  vi.stubGlobal("window", {});
});

describe("usuarioDaBarreira", () => {
  it("confere no servidor uma vez e reaproveita por 1 minuto", async () => {
    const { usuarioDaBarreira } = await carregar();
    getUser.mockResolvedValue({ data: { user: { id: "u1" } }, error: null });
    let t = 0;
    expect((await usuarioDaBarreira(() => t))?.id).toBe("u1");
    t = 30_000;
    await usuarioDaBarreira(() => t);
    expect(getUser).toHaveBeenCalledTimes(1);
    t = 61_000;
    await usuarioDaBarreira(() => t);
    expect(getUser).toHaveBeenCalledTimes(2);
  });

  it("sem usuário não guarda: o próximo acesso pergunta de novo", async () => {
    const { usuarioDaBarreira } = await carregar();
    getUser.mockResolvedValue({ data: { user: null }, error: { message: "x" } });
    expect(await usuarioDaBarreira()).toBeNull();
    expect(await usuarioDaBarreira()).toBeNull();
    expect(getUser).toHaveBeenCalledTimes(2);
  });

  it("login ou logout limpa o que estava guardado", async () => {
    const { usuarioDaBarreira } = await carregar();
    getUser.mockResolvedValue({ data: { user: { id: "u1" } }, error: null });
    await usuarioDaBarreira();
    aoMudarSessao?.("SIGNED_OUT");
    await usuarioDaBarreira();
    expect(getUser).toHaveBeenCalledTimes(2);
  });
});

describe("temAlgumPapel", () => {
  it("guarda só o resultado positivo", async () => {
    const { temAlgumPapel } = await carregar();
    maybeSingle.mockResolvedValue({ data: { role: "admin" } });
    expect(await temAlgumPapel("u1", ["admin", "admin_master"])).toBe(true);
    expect(await temAlgumPapel("u1", ["admin_master", "admin"])).toBe(true);
    expect(maybeSingle).toHaveBeenCalledTimes(1);
  });

  it("negado nunca fica guardado: quem acabou de ganhar acesso entra", async () => {
    const { temAlgumPapel } = await carregar();
    maybeSingle.mockResolvedValueOnce({ data: null });
    expect(await temAlgumPapel("u1", ["admin"])).toBe(false);
    maybeSingle.mockResolvedValueOnce({ data: { role: "admin" } });
    expect(await temAlgumPapel("u1", ["admin"])).toBe(true);
    expect(maybeSingle).toHaveBeenCalledTimes(2);
  });

  it("erro de rede vira negado e não é guardado", async () => {
    const { temAlgumPapel } = await carregar();
    maybeSingle.mockRejectedValueOnce(new Error("rede"));
    expect(await temAlgumPapel("u1", ["admin"])).toBe(false);
  });
});
