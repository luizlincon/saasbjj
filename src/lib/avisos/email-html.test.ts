import { describe, expect, it } from "vitest";
import { montarEmailHtml, primeiroLink } from "./email-html";

describe("montarEmailHtml", () => {
  it("escapa HTML do texto (nome malicioso não vira tag)", () => {
    const html = montarEmailHtml("Oi <script>alert(1)</script> & cia");
    expect(html).not.toContain("<script>");
    expect(html).toContain("&lt;script&gt;");
    expect(html).toContain("&amp; cia");
  });

  it("converte *negrito* e _itálico_ do WhatsApp", () => {
    const html = montarEmailHtml("Olá *Ana*, veja _isto_.");
    expect(html).toContain("<strong>Ana</strong>");
    expect(html).toContain("<em>isto</em>");
  });

  it("vira link sem levar a pontuação final", () => {
    const html = montarEmailHtml("Pague: https://www.asaas.com/i/abc123.");
    expect(html).toContain('href="https://www.asaas.com/i/abc123"');
    expect(html).toContain("</a>.");
  });

  it("só põe botão quando há rótulo e link", () => {
    expect(montarEmailHtml("sem link", { rotuloBotao: "Pagar" })).not.toContain("Pagar");
    expect(montarEmailHtml("https://x.com/a", {})).not.toContain("border-radius:8px");
    expect(montarEmailHtml("https://x.com/a", { rotuloBotao: "Pagar" })).toContain(">Pagar</a>");
  });

  it("parágrafos e quebras de linha", () => {
    const html = montarEmailHtml("linha1\nlinha2\n\nnovo");
    expect(html).toContain("linha1<br>linha2");
    expect(html.match(/<p style="margin:0 0 14px/g)).toHaveLength(2);
  });
});

describe("primeiroLink", () => {
  it("acha o primeiro link", () => expect(primeiroLink("a https://x.com/1, b https://y.com")).toBe("https://x.com/1"));
  it("sem link, null", () => expect(primeiroLink("nada")).toBeNull());
});
