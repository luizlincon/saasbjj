import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/integrations/supabase/client.server", () => ({ supabaseAdminBruto: {} }));
vi.mock("@/lib/auth-context.server", () => ({ getOptionalUserId: vi.fn() }));

import { limparCachesDeAcademia, resolverAcademiaDaRequisicao, type DepsDaRequisicao } from "./academia-requisicao.server";

const req = (cab: Record<string, string> = {}) => new Request("http://x/", { headers: cab });

function deps(sobre: Partial<DepsDaRequisicao> = {}): DepsDaRequisicao & { chamadas: string[] } {
  const chamadas: string[] = [];
  return {
    chamadas,
    userId: async () => null,
    academiaDoUsuario: async (u) => (chamadas.push(`usuario:${u}`), "A-do-usuario"),
    academiaPorSlug: async (s) => (chamadas.push(`slug:${s}`), s === "outra" ? "B-da-slug" : null),
    academiaUnica: async () => (chamadas.push("unica"), "A-unica"),
    agora: () => 1_000,
    ...sobre,
  };
}

describe("resolverAcademiaDaRequisicao", () => {
  beforeEach(() => limparCachesDeAcademia());

  it("usuário logado: a academia dele, mesmo que o navegador mande outro slug", async () => {
    const d = deps({ userId: async () => "u1" });
    expect(await resolverAcademiaDaRequisicao(req({ "x-academia": "outra" }), d)).toBe("A-do-usuario");
    expect(d.chamadas).toEqual(["usuario:u1"]);
  });

  it("usuário logado sem academia: NÃO cai em outra", async () => {
    const d = deps({ userId: async () => "u1", academiaDoUsuario: async () => null });
    expect(await resolverAcademiaDaRequisicao(req(), d)).toBeNull();
    expect(d.chamadas).toEqual([]);
  });

  it("visitante com slug: usa a slug; slug desconhecida = nenhuma (não adivinha)", async () => {
    expect(await resolverAcademiaDaRequisicao(req({ "x-academia": "Outra" }), deps())).toBe("B-da-slug");
    expect(await resolverAcademiaDaRequisicao(req({ "x-academia": "nao-existe" }), deps())).toBeNull();
  });

  it("slug mal formada é ignorada e cai na academia única", async () => {
    expect(await resolverAcademiaDaRequisicao(req({ "x-academia": "../etc" }), deps())).toBe("A-unica");
  });

  it("visitante sem slug: a academia única (ou nenhuma quando há 2+)", async () => {
    expect(await resolverAcademiaDaRequisicao(req(), deps())).toBe("A-unica");
    limparCachesDeAcademia();
    expect(await resolverAcademiaDaRequisicao(req(), deps({ academiaUnica: async () => null }))).toBeNull();
  });

  it("guarda a academia do usuário por um tempo (uma consulta só)", async () => {
    const d = deps({ userId: async () => "u1" });
    await resolverAcademiaDaRequisicao(req(), d);
    await resolverAcademiaDaRequisicao(req(), d);
    expect(d.chamadas).toEqual(["usuario:u1"]);
  });

  it("erro ao resolver devolve nenhuma (fecha, não abre)", async () => {
    const d = deps({ userId: async () => { throw new Error("boom"); } });
    expect(await resolverAcademiaDaRequisicao(req(), d)).toBeNull();
  });
});
