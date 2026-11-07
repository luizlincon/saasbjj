import { createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";
import { gerarTokenTerminal, segredoConfere } from "./facial-auth.server";

describe("gerarTokenTerminal", () => {
  it("gera_token_igual_ao_vetor_do_contrato", () => {
    // Contrato: v1.<terminal_id>.<exp_unix>.<hex>, hex = HMAC-SHA256(segredo, "v1.<terminal_id>.<exp_unix>")
    const exp = 1000 + 60;
    const hex = createHmac("sha256", "s").update(`v1.terminal-01.${exp}`).digest("hex");
    expect(gerarTokenTerminal("s", "terminal-01", 1000, 60)).toBe(`v1.terminal-01.${exp}.${hex}`);
  });

  it("validade_padrao_e_12_horas", () => {
    const token = gerarTokenTerminal("s", "terminal-01", 1000);
    expect(token.split(".")[2]).toBe(String(1000 + 43200));
  });

  it.each(["", "a.b", "com espaco", "x".repeat(33), "acentuação"])(
    "terminal_id_invalido_e_rejeitado: %j",
    (id) => {
      expect(() => gerarTokenTerminal("s", id, 1000)).toThrow();
    },
  );

  it("sem_segredo_lanca", () => {
    expect(() => gerarTokenTerminal("", "terminal-01", 1000)).toThrow();
  });
});

describe("segredoConfere", () => {
  it("aceita_igual", () => {
    expect(segredoConfere("abc123", "abc123")).toBe(true);
  });

  it.each([
    ["diferente", "abc124", "abc123"],
    ["tamanho diferente", "abc", "abc123"],
    ["vazio", "", "abc123"],
    ["nulo", null, "abc123"],
  ])("rejeita_%s", (_nome, recebido, esperado) => {
    expect(segredoConfere(recebido as string | null, esperado)).toBe(false);
  });

  it("rejeita_quando_esperado_nao_esta_configurado", () => {
    expect(segredoConfere("qualquer", undefined)).toBe(false);
    expect(segredoConfere("", "")).toBe(false);
  });
});
