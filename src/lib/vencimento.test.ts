import { describe, expect, it } from "vitest";
import { comODia, planejarMudancaDeVencimento, statusAposMudar, VencimentoError } from "./vencimento";
import { MARCA_QR_PIX_AUTOMATICO } from "./pix-automatico";

const TAXA = "Taxa de matrícula";
const m = (id: string, due_date: string, extra: Record<string, unknown> = {}) => ({ id, due_date, status: "pendente", ...extra });

const irmas = [m("dez", "2026-12-05"), m("jan", "2027-01-05"), m("fev", "2027-02-05"), m("mar", "2027-03-05")];

function plano(novaData: string, escopo: "so_esta" | "esta_e_futuras", extra: Partial<Parameters<typeof planejarMudancaDeVencimento>[0]> = {}) {
  return planejarMudancaDeVencimento({
    cobranca: irmas[0]!,
    irmas,
    novaData,
    escopo,
    hoje: "2026-12-04",
    prefixoTaxa: TAXA,
    ...extra,
  });
}

describe("planejarMudancaDeVencimento — só esta", () => {
  it("muda só a mensalidade escolhida e não mexe no dia da matrícula", () => {
    const p = plano("2026-12-20", "so_esta");
    expect(p.novoDia).toBeNull();
    expect(p.alvos).toEqual([{ id: "dez", de: "2026-12-05", para: "2026-12-20" }]);
  });

  it("recusa mudar de mês (o gerador pularia ou repetiria um mês)", () => {
    expect(() => plano("2027-01-03", "so_esta")).toThrow(/mesmo mês/);
  });

  it("recusa data passada, data igual e data inválida", () => {
    expect(() => plano("2026-12-03", "so_esta")).toThrow(VencimentoError);
    expect(() => plano("2026-12-05", "so_esta")).toThrow(/já é o vencimento/);
    expect(() => plano("2026-02-30", "so_esta")).toThrow(/inválida/);
    expect(() => plano("abc", "so_esta")).toThrow(/inválida/);
  });

  it("aceita dia 29–31 só para esta mensalidade", () => {
    expect(plano("2026-12-31", "so_esta").alvos[0]?.para).toBe("2026-12-31");
  });

  it("recusa data em que a matrícula já tem outra mensalidade", () => {
    const outras = [...irmas, m("extra", "2026-12-20")];
    expect(() => plano("2026-12-20", "so_esta", { irmas: outras })).toThrow(/outra mensalidade/);
  });
});

describe("planejarMudancaDeVencimento — esta e as futuras", () => {
  it("move a escolhida e cada futura para o dia novo, cada uma no seu mês", () => {
    const p = plano("2026-12-20", "esta_e_futuras");
    expect(p.novoDia).toBe(20);
    expect(p.alvos.map((a) => a.para)).toEqual(["2026-12-20", "2027-01-20", "2027-02-20", "2027-03-20"]);
    expect(p.puladas).toEqual([]);
  });

  it("exige dia de 1 a 28 para valer daqui para frente", () => {
    expect(() => plano("2026-12-30", "esta_e_futuras")).toThrow(/entre 1 e 28/);
  });

  it("não move futura paga, cancelada ou já na data nova; nem cobrança de produto", () => {
    const lista = [
      m("dez", "2026-12-05"),
      m("jan", "2027-01-05", { status: "pago" }),
      m("fev", "2027-02-05", { status: "cancelado" }),
      m("mar", "2027-03-20"),
      m("prod", "2027-04-05", { product_id: "p1" }),
      m("taxa", "2027-05-05", { description: `${TAXA} da academia` }),
    ];
    const p = plano("2026-12-20", "esta_e_futuras", { irmas: lista, cobranca: lista[0]! });
    expect(p.alvos.map((a) => a.id)).toEqual(["dez"]);
  });

  it("pula (e avisa) futura em PIX único aberto e a paga pelo QR do Pix Automático", () => {
    const lista = [
      m("dez", "2026-12-05"),
      m("jan", "2027-01-05", { em_grupo: true }),
      m("fev", "2027-02-05", { notes: `${MARCA_QR_PIX_AUTOMATICO}abc` }),
      m("mar", "2027-03-05"),
    ];
    const p = plano("2026-12-20", "esta_e_futuras", { irmas: lista, cobranca: lista[0]! });
    expect(p.alvos.map((a) => a.id)).toEqual(["dez", "mar"]);
    expect(p.puladas.map((x) => x.id)).toEqual(["jan", "fev"]);
  });

  it("dia 28 existe em fevereiro; nunca gera data inexistente", () => {
    expect(comODia("2027-02-05", 28)).toBe("2027-02-28");
    expect(comODia("2027-02-05", 31)).toBe("2027-02-28");
    expect(plano("2026-12-28", "esta_e_futuras").alvos.map((a) => a.para)).toContain("2027-02-28");
  });
});

describe("travas da cobrança escolhida", () => {
  it("só mensalidade em aberto, fora de PIX único e sem QR do Pix Automático", () => {
    expect(() => plano("2026-12-20", "so_esta", { cobranca: m("x", "2026-12-05", { status: "pago" }) })).toThrow(/em aberto/);
    expect(() => plano("2026-12-20", "so_esta", { cobranca: m("x", "2026-12-05", { product_id: "p" }) })).toThrow(/produto/);
    expect(() => plano("2026-12-20", "so_esta", { cobranca: m("x", "2026-12-05", { description: TAXA }) })).toThrow(/taxa/);
    expect(() => plano("2026-12-20", "so_esta", { cobranca: m("x", "2026-12-05", { em_grupo: true }) })).toThrow(/PIX único/);
    expect(() => plano("2026-12-20", "so_esta", { cobranca: m("x", "2026-12-05", { notes: MARCA_QR_PIX_AUTOMATICO }) })).toThrow(/Pix Automático/);
  });

  it("vencida que ganha data de hoje em diante volta a pendente", () => {
    expect(statusAposMudar("vencido", "2026-12-20", "2026-12-04")).toBe("pendente");
    expect(statusAposMudar("vencido", "2026-12-04", "2026-12-04")).toBe("pendente");
    expect(statusAposMudar("pendente", "2026-12-20", "2026-12-04")).toBe("pendente");
  });
});
