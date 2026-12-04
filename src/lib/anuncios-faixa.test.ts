import { describe, expect, it } from "vitest";
import { semFaixaDeAnuncios } from "./anuncios";

describe("semFaixaDeAnuncios", () => {
  it("some nas telas de gestão, pagamento e troca de senha (e subrotas)", () => {
    for (const p of ["/anuncios", "/anuncios/novo", "/regularizacao", "/regularizacao/", "/trocar-senha"]) expect(semFaixaDeAnuncios(p)).toBe(true);
  });
  it("continua nas demais telas (e não confunde prefixos parecidos)", () => {
    for (const p of ["/painel", "/minhas-aulas", "/loja", "/regularizacao-x", "/anuncios-extra", "/"]) expect(semFaixaDeAnuncios(p)).toBe(false);
  });
});
