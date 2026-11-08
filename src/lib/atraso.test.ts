import { describe, expect, it } from "vitest";
import { camposAsaas, lerRegraAtraso, valorComAtraso } from "./atraso";

describe("lerRegraAtraso", () => {
  it("aceita_virgula_e_arredonda", () => {
    expect(lerRegraAtraso("2", "1")).toEqual({ ok: true, valor: { multa: 2, jurosMensal: 1 } });
    expect(lerRegraAtraso("1,5", "0,333")).toEqual({ ok: true, valor: { multa: 1.5, jurosMensal: 0.33 } });
  });
  it("zero_desliga", () => expect(lerRegraAtraso("0", "0")).toEqual({ ok: true, valor: { multa: 0, jurosMensal: 0 } }));
  it("recusa_acima_do_limite_legal_vazio_e_texto", () => {
    expect(lerRegraAtraso("3", "1").ok).toBe(false);
    expect(lerRegraAtraso("2", "1,5").ok).toBe(false);
    expect(lerRegraAtraso("", "1").ok).toBe(false);
    expect(lerRegraAtraso("abc", "1").ok).toBe(false);
    expect(lerRegraAtraso("-1", "1").ok).toBe(false);
  });
});

describe("valorComAtraso", () => {
  const regra = { multa: 2, jurosMensal: 1 };
  it("sem_atraso_nao_cobra_nada_a_mais", () =>
    expect(valorComAtraso(130, 0, regra)).toEqual({ original: 130, multa: 0, juros: 0, total: 130 }));
  it("130_com_10_dias", () => {
    // multa 2,60 + juros 130 * 1%/30 * 10 = 0,43
    expect(valorComAtraso(130, 10, regra)).toEqual({ original: 130, multa: 2.6, juros: 0.43, total: 133.03 });
  });
  it("juros_crescem_com_os_dias", () => {
    expect(valorComAtraso(130, 30, regra).juros).toBe(1.3);
  });
});

describe("camposAsaas", () => {
  it("manda_os_dois", () => expect(camposAsaas({ multa: 2, jurosMensal: 1 })).toEqual({ fine: { value: 2 }, interest: { value: 1 } }));
  it("omite_zerados", () => {
    expect(camposAsaas({ multa: 0, jurosMensal: 1 })).toEqual({ interest: { value: 1 } });
    expect(camposAsaas({ multa: 0, jurosMensal: 0 })).toEqual({});
  });
});
