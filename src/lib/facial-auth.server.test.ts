import { createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";
import { academiaParaVps, gerarTokenTerminal, segredoConfere } from "./facial-auth.server";

const ACADEMIA = "00000000-0000-0000-0000-000000000001";
const A32 = "00000000000000000000000000000001";

describe("gerarTokenTerminal", () => {
  it("gera_token_igual_ao_vetor_do_contrato", () => {
    // Contrato: v2.<academia_id>.<terminal_id>.<exp_unix>.<hex>, hex = HMAC-SHA256(segredo, tudo antes do hex)
    const exp = 1000 + 60;
    const hex = createHmac("sha256", "s").update(`v2.${A32}.terminal-01.${exp}`).digest("hex");
    expect(gerarTokenTerminal("s", ACADEMIA, "terminal-01", 1000, 60)).toBe(`v2.${A32}.terminal-01.${exp}.${hex}`);
  });

  it("validade_padrao_e_12_horas", () => {
    const token = gerarTokenTerminal("s", ACADEMIA, "terminal-01", 1000);
    expect(token.split(".")[3]).toBe(String(1000 + 43200));
  });

  it.each(["", "a.b", "com espaco", "x".repeat(33), "acentuação"])(
    "terminal_id_invalido_e_rejeitado: %j",
    (id) => {
      expect(() => gerarTokenTerminal("s", ACADEMIA, id, 1000)).toThrow();
    },
  );

  it("a_academia_entra_no_token_e_na_assinatura", () => {
    const outra = "0123456789abcdef0123456789abcdef";
    const a = gerarTokenTerminal("s", ACADEMIA, "terminal-01", 1000);
    const b = gerarTokenTerminal("s", outra, "terminal-01", 1000);
    expect(a.split(".")[1]).toBe(A32);
    expect(b.split(".")[1]).toBe(outra);
    expect(a.split(".")[4]).not.toBe(b.split(".")[4]);
  });

  it.each(["", "abc", "zzzzzzzz-0000-0000-0000-000000000001"])("academia_invalida_e_rejeitada: %j", (id) => {
    expect(() => gerarTokenTerminal("s", id, "terminal-01", 1000)).toThrow();
    expect(() => academiaParaVps(id)).toThrow();
  });

  it("sem_segredo_lanca", () => {
    expect(() => gerarTokenTerminal("", ACADEMIA, "terminal-01", 1000)).toThrow();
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
