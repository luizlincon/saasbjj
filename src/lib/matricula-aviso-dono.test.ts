import { describe, expect, it } from "vitest";
import { textoNovaMatricula } from "./matricula-aviso-dono";

describe("textoNovaMatricula", () => {
  it("traz aluno, responsável, plano, valores, origem, telefone e o link da aba", () => {
    const t = textoNovaMatricula({ aluno: "Pedro Lima", responsavel: "Carla Lima", plano: "Checkmat Kids 2x", mensalidade: 150, pago: 250, telefone: "(61) 99999-0000", origem: "recepcao", site: "https://www.progressivebjj.com.br/" });
    expect(t).toContain("*Nova matrícula paga*");
    expect(t).toContain("Pedro Lima (responsável: Carla Lima)");
    expect(t).toContain("Plano: Checkmat Kids 2x · R$ 150,00/mês");
    expect(t).toContain("Pagou agora: R$ 250,00");
    expect(t).toContain("na recepção");
    expect(t).toContain("Telefone: (61) 99999-0000");
    expect(t).toContain("https://www.progressivebjj.com.br/matriculas-do-mes");
  });
});
