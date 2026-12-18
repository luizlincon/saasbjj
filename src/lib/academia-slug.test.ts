import { describe, expect, it } from "vitest";
import { comSlugDaAcademia, cookieDaAcademia, guardarSlugDaUrl, slugDaAcademiaOuNull, slugDaRequisicao } from "./academia-slug";

describe("slugDaAcademiaOuNull", () => {
  it("normaliza e valida", () => {
    expect(slugDaAcademiaOuNull(" Progressive ")).toBe("progressive");
    for (const ruim of ["", null, undefined, "../x", "a b", "-a", "x".repeat(60)]) expect(slugDaAcademiaOuNull(ruim as never)).toBeNull();
  });
});

describe("slugDaRequisicao", () => {
  it("cabeçalho vence a URL, e a URL vence o cookie", () => {
    expect(slugDaRequisicao("http://x/m?a=url", "cab", "academia=cook")).toBe("cab");
    expect(slugDaRequisicao("http://x/m?a=url", null, "academia=cook")).toBe("url");
    expect(slugDaRequisicao("http://x/m", null, "outro=1; academia=cook")).toBe("cook");
    expect(slugDaRequisicao("http://x/m", null, null)).toBeNull();
  });
  it("valor inválido em uma fonte cai para a próxima", () => {
    expect(slugDaRequisicao("http://x/m?a=../x", null, "academia=cook")).toBe("cook");
    expect(slugDaRequisicao("http://x/m", "nao valido!", "academia=cook")).toBe("cook");
  });
});

describe("links e cookie", () => {
  it("comSlugDaAcademia respeita query e âncora existentes", () => {
    expect(comSlugDaAcademia("https://s/matricula", "gb")).toBe("https://s/matricula?a=gb");
    expect(comSlugDaAcademia("/loja?x=1#topo", "gb")).toBe("/loja?x=1&a=gb#topo");
  });
  it("guardarSlugDaUrl só grava slug válido", () => {
    const doc = { cookie: "" };
    expect(guardarSlugDaUrl(doc, "?a=gb")).toBe("gb");
    expect(doc.cookie).toBe(cookieDaAcademia("gb"));
    const vazio = { cookie: "" };
    expect(guardarSlugDaUrl(vazio, "?a=../x")).toBeNull();
    expect(vazio.cookie).toBe("");
  });
});
