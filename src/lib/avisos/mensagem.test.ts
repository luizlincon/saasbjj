import { describe, expect, it } from "vitest";
import { ASSUNTO, montarMensagem } from "./mensagem";

describe("montarMensagem", () => {
  it("substitui_as_variaveis", () => {
    expect(
      montarMensagem("Olá {{nome}}, {{link_regularizacao}}", {
        nome: "Ana",
        link_regularizacao: "https://x/y",
      }),
    ).toBe("Olá Ana, https://x/y");
  });

  it("variavel_ausente_vira_vazio", () => {
    expect(montarMensagem("Olá {{nome}}!", {})).toBe("Olá !");
  });
});

describe("ASSUNTO", () => {
  it("todo_tipo_de_aviso_tem_assunto_nao_vazio", () => {
    for (const tipo of [
      "lembrete_vespera",
      "vencimento",
      "atraso",
      "aviso_professor_atraso",
      "matricula_confirmada",
      "cobranca_avulsa",
      "graduacao",
      "ausencia",
    ] as const) {
      expect(ASSUNTO[tipo].length).toBeGreaterThan(0);
    }
  });
});
