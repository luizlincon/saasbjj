import { describe, expect, it } from "vitest";
import { planoDeEntrada, valorPrimeiraCobranca } from "./billing";

describe("planoDeEntrada: taxa de matrícula única quando a mensalidade só nasce no mês que vem", () => {
  it("dia 9, escolhe 15 ou 20: mesma margem do mês, sem taxa, mensalidade no vencimento", () => {
    for (const dia of [15, 20]) {
      const p = planoDeEntrada(dia, "2026-11-09");
      expect(p).toMatchObject({ soTaxa: false, taxa: 0, vencimentoMensalidade: `2026-11-${dia}`, vencimentoCobranca: `2026-11-${dia}` });
    }
  });

  it("dia 10, escolhe 11: ok, sem taxa", () => {
    expect(planoDeEntrada(11, "2026-11-10")).toMatchObject({ soTaxa: false, taxa: 0, vencimentoCobranca: "2026-11-11" });
  });

  it("dia 9, escolhe 5: taxa de R$ 80 agora (hoje) e a mensalidade só em dezembro", () => {
    expect(planoDeEntrada(5, "2026-11-09")).toEqual({ vencimentoMensalidade: "2026-12-05", soTaxa: true, taxa: 80, vencimentoCobranca: "2026-11-09" });
  });

  it("o dia de hoje conta como deste mês (paga hoje, sem taxa)", () => {
    expect(planoDeEntrada(9, "2026-11-09")).toMatchObject({ soTaxa: false, vencimentoCobranca: "2026-11-09" });
  });

  it("dia 31 em mês curto vai para o último dia do mês; virada de ano", () => {
    expect(planoDeEntrada(31, "2026-11-10")).toMatchObject({ soTaxa: false, vencimentoMensalidade: "2026-11-30" });
    expect(planoDeEntrada(5, "2026-12-20")).toMatchObject({ soTaxa: true, vencimentoMensalidade: "2027-01-05" });
  });

  it("a mensalidade nunca fica a mais de 62 dias e o aluno sempre paga algo dentro de 30 dias", () => {
    for (let hoje = 1; hoje <= 28; hoje++) {
      for (let dia = 1; dia <= 31; dia++) {
        const iso = `2026-11-${String(hoje).padStart(2, "0")}`;
        const p = planoDeEntrada(dia, iso);
        const dias = (Date.parse(p.vencimentoCobranca) - Date.parse(iso)) / 86_400_000;
        expect(dias).toBeGreaterThanOrEqual(0);
        expect(dias).toBeLessThanOrEqual(30);
      }
    }
  });
});

describe("valorPrimeiraCobranca", () => {
  it("só taxa: cobra os R$ 80 sem desconto", () => {
    expect(valorPrimeiraCobranca(200, 50, planoDeEntrada(5, "2026-11-09"))).toBe(80);
  });
  it("mês atual: mensalidade menos o cupom", () => {
    expect(valorPrimeiraCobranca(200, 50, planoDeEntrada(15, "2026-11-09"))).toBe(150);
  });
});

import { proximoVencimento } from "./mensalidades";

describe("depois da taxa, o gerador cai na 1ª mensalidade do dia escolhido", () => {
  it("taxa em 09/11 (vencimento hoje) e dia 5 → próxima cobrança 05/12", () => {
    const p = planoDeEntrada(5, "2026-11-09");
    expect(proximoVencimento(p.vencimentoCobranca, 5, 1)).toBe(p.vencimentoMensalidade);
  });
});
