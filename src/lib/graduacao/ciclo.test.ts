import { describe, expect, it } from "vitest";
import { adicionarMeses, calcularCiclo, MESES_POR_CICLO } from "./ciclo";

const base = { belt: "azul" as const, infantil: false, presencasNoCiclo: 20 };

describe("adicionarMeses", () => {
  it("soma meses de calendário", () => {
    expect(adicionarMeses("2026-08-15", 4)).toBe("2026-12-15");
    expect(adicionarMeses("2026-10-20", 4)).toBe("2027-02-20");
  });
  it("não passa do último dia do mês de chegada", () => {
    expect(adicionarMeses("2026-10-31", 4)).toBe("2027-02-28");
    expect(adicionarMeses("2027-10-31", 4)).toBe("2028-02-29");
    expect(adicionarMeses("2026-08-31", 1)).toBe("2026-09-30");
  });
});

describe("calcularCiclo", () => {
  it("o ciclo dura 4 meses", () => {
    expect(MESES_POR_CICLO).toBe(4);
  });

  it("ciclo em andamento: dias restantes, próximo grau e percentual", () => {
    const c = calcularCiclo({ ...base, degree: 1, inicioISO: "2026-10-04", hojeISO: "2026-12-04" });
    expect(c.fimISO).toBe("2027-02-04");
    expect(c.diasRestantes).toBe(62);
    expect(c.mesesDecorridos).toBe(2);
    expect(c.marco).toBe("proximo_grau");
    expect(c.grauAlvo).toBe(2);
    expect(c.faixaAlvo).toBeNull();
    expect(c.cicloCompleto).toBe(false);
    expect(c.prontoParaAvaliar).toBe(false);
    expect(c.percentual).toBe(50);
    expect(c.presencasNoCiclo).toBe(20);
  });

  it("graus restantes até o 4º grau", () => {
    expect(
      calcularCiclo({ ...base, degree: 0, inicioISO: "2026-12-01", hojeISO: "2026-12-04" })
        .grausRestantes,
    ).toBe(4);
    expect(
      calcularCiclo({ ...base, degree: 3, inicioISO: "2026-12-01", hojeISO: "2026-12-04" })
        .grausRestantes,
    ).toBe(1);
    expect(
      calcularCiclo({ ...base, degree: 4, inicioISO: "2026-12-01", hojeISO: "2026-12-04" })
        .grausRestantes,
    ).toBe(0);
  });

  it("no dia do fim o ciclo fecha: pronto para avaliar, mas nunca aprovado sozinho", () => {
    const c = calcularCiclo({ ...base, degree: 1, inicioISO: "2026-08-04", hojeISO: "2026-12-04" });
    expect(c.diasRestantes).toBe(0);
    expect(c.cicloCompleto).toBe(true);
    expect(c.prontoParaAvaliar).toBe(true);
    expect(c.percentual).toBe(100);
    expect(c.grauAlvo).toBe(2);
  });

  it("um dia antes do fim ainda não fechou", () => {
    const c = calcularCiclo({ ...base, degree: 1, inicioISO: "2026-08-05", hojeISO: "2026-12-04" });
    expect(c.diasRestantes).toBe(1);
    expect(c.cicloCompleto).toBe(false);
    expect(c.prontoParaAvaliar).toBe(false);
  });

  it("ciclo vencido há tempo continua pronto, com 0 dias e 100%", () => {
    const c = calcularCiclo({ ...base, degree: 2, inicioISO: "2025-01-10", hojeISO: "2026-12-04" });
    expect(c.diasRestantes).toBe(0);
    expect(c.percentual).toBe(100);
    expect(c.prontoParaAvaliar).toBe(true);
  });

  it("início de ciclo no fim do mês respeita o último dia", () => {
    const c = calcularCiclo({ ...base, degree: 0, inicioISO: "2026-10-31", hojeISO: "2027-02-28" });
    expect(c.fimISO).toBe("2027-02-28");
    expect(c.cicloCompleto).toBe(true);
  });

  it("depois do 4º grau o marco é a avaliação de faixa (próximo ciclo de 4 meses)", () => {
    const c = calcularCiclo({
      ...base,
      belt: "azul",
      degree: 4,
      inicioISO: "2026-10-04",
      hojeISO: "2026-12-04",
    });
    expect(c.marco).toBe("avaliacao_faixa");
    expect(c.faixaAlvo).toBe("roxa");
    expect(c.grauAlvo).toBeNull();
    expect(c.cicloCompleto).toBe(false);
    const pronto = calcularCiclo({
      ...base,
      belt: "azul",
      degree: 4,
      inicioISO: "2026-08-04",
      hojeISO: "2026-12-04",
    });
    expect(pronto.prontoParaAvaliar).toBe(true);
  });

  it("criança: a Branca vai para Cinza e Branca, e Verde e Preta para a Azul", () => {
    expect(
      calcularCiclo({
        belt: "branca",
        degree: 4,
        infantil: true,
        inicioISO: "2026-01-01",
        hojeISO: "2026-12-04",
        presencasNoCiclo: 0,
      }).faixaAlvo,
    ).toBe("cinza_e_branca");
    expect(
      calcularCiclo({
        belt: "branca",
        degree: 4,
        infantil: false,
        inicioISO: "2026-01-01",
        hojeISO: "2026-12-04",
        presencasNoCiclo: 0,
      }).faixaAlvo,
    ).toBe("azul");
    expect(
      calcularCiclo({
        belt: "verde_e_preta",
        degree: 4,
        infantil: true,
        inicioISO: "2026-01-01",
        hojeISO: "2026-12-04",
        presencasNoCiclo: 0,
      }).faixaAlvo,
    ).toBe("azul");
  });

  it("faixa final (preta): sem contagem nem avaliação", () => {
    const c = calcularCiclo({
      belt: "preta",
      degree: 2,
      infantil: false,
      inicioISO: "2020-01-01",
      hojeISO: "2026-12-04",
      presencasNoCiclo: 5,
    });
    expect(c.marco).toBe("faixa_final");
    expect(c.grauAlvo).toBeNull();
    expect(c.faixaAlvo).toBeNull();
    expect(c.prontoParaAvaliar).toBe(false);
    expect(c.cicloCompleto).toBe(false);
  });

  it("grau fora do intervalo é limitado a 0..4", () => {
    expect(
      calcularCiclo({ ...base, degree: 9, inicioISO: "2026-12-01", hojeISO: "2026-12-04" })
        .grausRestantes,
    ).toBe(0);
    expect(
      calcularCiclo({ ...base, degree: -1, inicioISO: "2026-12-01", hojeISO: "2026-12-04" })
        .grausRestantes,
    ).toBe(4);
  });

  it("início no futuro (dado ruim) não gera dias negativos nem percentual negativo", () => {
    const c = calcularCiclo({ ...base, degree: 0, inicioISO: "2026-12-20", hojeISO: "2026-12-04" });
    expect(c.percentual).toBe(0);
    expect(c.mesesDecorridos).toBe(0);
    expect(c.diasRestantes).toBeGreaterThan(0);
  });

  it("presenças negativas ou fracionadas viram inteiro >= 0", () => {
    expect(
      calcularCiclo({
        ...base,
        degree: 0,
        inicioISO: "2026-12-01",
        hojeISO: "2026-12-04",
        presencasNoCiclo: -3,
      }).presencasNoCiclo,
    ).toBe(0);
    expect(
      calcularCiclo({
        ...base,
        degree: 0,
        inicioISO: "2026-12-01",
        hojeISO: "2026-12-04",
        presencasNoCiclo: 7.9,
      }).presencasNoCiclo,
    ).toBe(7);
  });
});

describe("ciclo com duração configurável (Fase 9)", () => {
  const entrada = { belt: "azul" as const, degree: 1, infantil: false, presencasNoCiclo: 5 };

  it("sem informar, vale o padrão de 4 meses e a duração vai no resultado", () => {
    const c = calcularCiclo({ ...entrada, inicioISO: "2026-10-04", hojeISO: "2026-12-04" });
    expect(c.mesesPorCiclo).toBe(4);
    expect(c.fimISO).toBe("2027-02-04");
  });

  it("ciclo de 3 e de 6 meses muda o fim, os dias restantes e quando fecha", () => {
    const tres = calcularCiclo({ ...entrada, inicioISO: "2026-09-04", hojeISO: "2026-12-04", mesesPorCiclo: 3 });
    expect(tres.mesesPorCiclo).toBe(3);
    expect(tres.fimISO).toBe("2026-12-04");
    expect(tres.cicloCompleto).toBe(true);
    expect(tres.prontoParaAvaliar).toBe(true);

    const seis = calcularCiclo({ ...entrada, inicioISO: "2026-09-04", hojeISO: "2026-12-04", mesesPorCiclo: 6 });
    expect(seis.fimISO).toBe("2027-03-04");
    expect(seis.cicloCompleto).toBe(false);
    expect(seis.diasRestantes).toBe(90);
  });

  it("duração inválida (0, negativa, fracionada) volta ao padrão sem quebrar", () => {
    for (const m of [0, -2, 2.5, Number.NaN]) {
      const c = calcularCiclo({ ...entrada, inicioISO: "2026-10-04", hojeISO: "2026-12-04", mesesPorCiclo: m });
      expect(c.mesesPorCiclo).toBe(4);
    }
  });

  it("faixa final continua sem ciclo, mas informa a duração", () => {
    const c = calcularCiclo({ belt: "preta", degree: 2, infantil: false, inicioISO: "2020-01-01", hojeISO: "2026-12-04", presencasNoCiclo: 0, mesesPorCiclo: 6 });
    expect(c.marco).toBe("faixa_final");
    expect(c.mesesPorCiclo).toBe(6);
  });
});
