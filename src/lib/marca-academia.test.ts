import { describe, expect, it } from "vitest";
import { corSegura, linkWhatsapp, logoSegura, sanitizarMarca, validarEntradaMarca, whatsappSeguro } from "./marca-academia";

describe("logoSegura", () => {
  it("aceita https público e caminho local", () => {
    expect(logoSegura("https://cdn.exemplo.com/logo.png")).toBe("https://cdn.exemplo.com/logo.png");
    expect(logoSegura("/logos/academia.png")).toBe("/logos/academia.png");
    expect(logoSegura("/api/public/loja-imagem/x")).toBeNull();
    expect(logoSegura("https://127.0.0.1/logo.png")).toBeNull();
    expect(logoSegura("https://192.168.0.10/logo.png")).toBeNull();
    expect(logoSegura("https://servidor.local/logo.png")).toBeNull();
  });
  it("recusa esquemas perigosos e truques de URL", () => {
    for (const ruim of [
      "javascript:alert(1)",
      "data:image/svg+xml,<svg onload=alert(1)>",
      "http://exemplo.com/logo.png",
      "//evil.example/logo.png",
      "https://user:senha@exemplo.com/logo.png",
      "https://localhost/logo.png",
      'https://exemplo.com/logo.png" onerror="alert(1)',
      "/\\evil.example/logo.png",
      "",
      null,
      undefined,
      42,
    ]) {
      expect(logoSegura(ruim as never)).toBeNull();
    }
  });
});

describe("corSegura / whatsappSeguro", () => {
  it("cor só #rrggbb", () => {
    expect(corSegura("#0E3A5D")).toBe("#0e3a5d");
    for (const ruim of ["red", "#fff", "#0e3a5d; background:url(x)", "expression(alert(1))", null]) {
      expect(corSegura(ruim as never)).toBeNull();
    }
  });
  it("whatsapp normaliza com país e recusa lixo", () => {
    expect(whatsappSeguro("(61) 99999-1111")).toBe("5561999991111");
    expect(whatsappSeguro("+55 11 98888-7777")).toBe("5511988887777");
    expect(whatsappSeguro("abc")).toBeNull();
    expect(whatsappSeguro("123")).toBeNull();
  });
});

describe("sanitizarMarca", () => {
  it("campo inválido vira null, nome/endereço perdem controle", () => {
    const marca = sanitizarMarca({
      nome: "  Academia\u0000 Exemplo  ",
      slug: "exemplo",
      logo_url: "javascript:alert(1)",
      cor_primaria: "red; } body{display:none}",
      whatsapp: "(61) 99999-1111",
      endereco: "Rua A, 100\u0007",
    });
    expect(marca).toEqual({
      nome: "Academia Exemplo",
      slug: "exemplo",
      logoUrl: null,
      corPrimaria: null,
      whatsapp: "5561999991111",
      endereco: "Rua A, 100",
    });
  });
  it("sem nome ou slug, sem marca", () => {
    expect(sanitizarMarca(null)).toBeNull();
    expect(sanitizarMarca({ nome: "", slug: "x" })).toBeNull();
  });
});

describe("validarEntradaMarca / linkWhatsapp", () => {
  it("vazio limpa, válido normaliza", () => {
    expect(validarEntradaMarca({ logoUrl: "", corPrimaria: "", whatsapp: "", endereco: "" })).toEqual({
      ok: true,
      valor: { logo_url: null, cor_primaria: null, whatsapp: null, endereco: null },
    });
    const r = validarEntradaMarca({ logoUrl: "https://exemplo.com/l.png", corPrimaria: "#00AA55", whatsapp: "61 99999-1111", endereco: "Rua B" });
    expect(r.ok && r.valor).toEqual({ logo_url: "https://exemplo.com/l.png", cor_primaria: "#00aa55", whatsapp: "5561999991111", endereco: "Rua B" });
  });
  it("inválido devolve erro e não grava", () => {
    expect(validarEntradaMarca({ logoUrl: "http://exemplo.com/l.png", corPrimaria: "", whatsapp: "", endereco: "" }).ok).toBe(false);
    expect(validarEntradaMarca({ logoUrl: "", corPrimaria: "azul", whatsapp: "", endereco: "" }).ok).toBe(false);
    expect(validarEntradaMarca({ logoUrl: "", corPrimaria: "", whatsapp: "123", endereco: "" }).ok).toBe(false);
  });
  it("link wa.me só com número válido", () => {
    expect(linkWhatsapp({ nome: "X", slug: "x", logoUrl: null, corPrimaria: null, whatsapp: "5561999991111", endereco: null })).toBe("https://wa.me/5561999991111");
    expect(linkWhatsapp(null)).toBeNull();
  });
});
