import { describe, expect, it } from "vitest";
import {
  LIMITE_ALUNOS_POR_LOTE,
  dataBR,
  lerValor,
  rotuloStatusCobranca,
  totalDoLote,
  validarCobrancaEmMassa,
  valorParaAviso,
} from "./lote";

// 2026-11-03 02:00 UTC = 02/11 23:00 em Brasília (ainda é dia 2 no Brasil)
const AGORA = new Date("2026-11-03T02:00:00Z");

describe("validarCobrancaEmMassa", () => {
  it("aceita_lote_valido_com_vencimento_de_hoje_em_brasilia", () => {
    expect(
      validarCobrancaEmMassa({ quantidade: 3, vencimento: "2026-11-02", agora: AGORA }),
    ).toEqual({
      ok: true,
    });
  });

  it("recusa_vencimento_anterior_a_hoje_em_brasilia_mesmo_se_em_utc_ja_e_outro_dia", () => {
    const r = validarCobrancaEmMassa({ quantidade: 1, vencimento: "2026-11-01", agora: AGORA });
    expect(r).toMatchObject({ ok: false, motivo: "vencimento_passado" });
  });

  it("aceita_vencimento_futuro", () => {
    expect(
      validarCobrancaEmMassa({ quantidade: 1, vencimento: "2027-01-10", agora: AGORA }).ok,
    ).toBe(true);
  });

  it("recusa_lote_vazio", () => {
    expect(
      validarCobrancaEmMassa({ quantidade: 0, vencimento: "2026-11-10", agora: AGORA }),
    ).toMatchObject({
      ok: false,
      motivo: "sem_alunos",
    });
  });

  it("aceita_exatamente_o_limite_e_recusa_acima", () => {
    expect(LIMITE_ALUNOS_POR_LOTE).toBe(200);
    expect(
      validarCobrancaEmMassa({ quantidade: 200, vencimento: "2026-11-10", agora: AGORA }).ok,
    ).toBe(true);
    expect(
      validarCobrancaEmMassa({ quantidade: 201, vencimento: "2026-11-10", agora: AGORA }),
    ).toMatchObject({
      ok: false,
      motivo: "lote_grande",
    });
  });

  it.each(["", "10/11/2026", "2026-13-01", "2026-02-30", "amanha"])(
    "recusa_vencimento_mal_formado_%s",
    (vencimento) => {
      expect(validarCobrancaEmMassa({ quantidade: 1, vencimento, agora: AGORA })).toMatchObject({
        ok: false,
        motivo: "vencimento_invalido",
      });
    },
  );

  it("toda_recusa_traz_mensagem_em_portugues", () => {
    const r = validarCobrancaEmMassa({ quantidade: 0, vencimento: "2026-11-10", agora: AGORA });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.mensagem).toMatch(/aluno/i);
  });
});

describe("valorParaAviso", () => {
  it("formata_em_reais_com_espaco_comum_nao_o_insecavel", () => {
    expect(valorParaAviso(150)).toBe("R$ 150,00");
    expect(valorParaAviso("1234.5")).toBe("R$ 1.234,50");
  });
});

describe("dataBR", () => {
  it("converte_iso_para_dd_mm_aaaa_sem_depender_do_fuso", () => {
    expect(dataBR("2026-11-10")).toBe("10/11/2026");
    expect(dataBR("2027-01-05")).toBe("05/01/2027");
  });
});

describe("totalDoLote", () => {
  it("multiplica_sem_erro_de_ponto_flutuante", () => {
    expect(totalDoLote(3, 0.1)).toBe(0.3);
    expect(totalDoLote(7, 150)).toBe(1050);
    expect(totalDoLote(3, 33.33)).toBe(99.99);
  });
});

describe("rotuloStatusCobranca", () => {
  it("traduz_todos_os_status", () => {
    expect(rotuloStatusCobranca("cobrado")).toBe("Cobrado");
    expect(rotuloStatusCobranca("ja_cobrado")).toBe("Já cobrado");
    expect(rotuloStatusCobranca("sem_matricula_ativa")).toBe("Sem matrícula ativa");
    expect(rotuloStatusCobranca("sem_cpf")).toBe("Sem CPF do pagador");
    expect(rotuloStatusCobranca("erro")).toBe("Erro");
  });
});

describe("lerValor", () => {
  it.each([
    ["150", 150],
    ["150,5", 150.5],
    ["150,50", 150.5],
    ["1.234,56", 1234.56],
    ["R$ 99,90", 99.9],
    ["150.00", 150],
    ["  80  ", 80],
  ])("aceita_%s", (texto, esperado) => {
    expect(lerValor(texto)).toBe(esperado);
  });

  it.each(["", "abc", "0", "0,00", "-5", "10,999", "1,2,3", "R$"])("recusa_%s", (texto) => {
    expect(lerValor(texto)).toBeNull();
  });
});
