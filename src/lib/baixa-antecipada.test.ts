import { describe, expect, it } from "vitest";
import {
  assinaturaDosAlvos,
  BaixaAntecipadaError,
  MESES_MAXIMO,
  planejarBaixaDeMeses,
  totalDosAlvos,
  type CobrancaDaMatricula,
} from "./baixa-antecipada";

const c = (sobre: Partial<CobrancaDaMatricula> & { id: string; due_date: string }): CobrancaDaMatricula => ({
  status: "pendente",
  amount: 210,
  product_id: null,
  description: "Mensalidade",
  ...sobre,
});

const base = { diaVencimento: 10, valorMensal: 210 };

describe("planejarBaixaDeMeses", () => {
  it("so_a_1a_paga_pede_mais_5_meses_novos_depois_do_ultimo_vencimento", () => {
    const p = planejarBaixaDeMeses({ ...base, meses: 5, cobrancas: [c({ id: "a", due_date: "2026-12-10", status: "pago" })] });
    expect(p.alvos.map((a) => a.dueDate)).toEqual(["2027-01-10", "2027-02-10", "2027-03-10", "2027-04-10", "2027-05-10"]);
    expect(p.alvos.every((a) => a.chargeId === null && a.amount === 210)).toBe(true);
  });

  it("cobrancas_em_aberto_entram_primeiro_e_viram_encerramento_o_resto_e_criado", () => {
    const p = planejarBaixaDeMeses({
      ...base,
      meses: 6,
      cobrancas: [
        c({ id: "a", due_date: "2026-12-10", status: "pago" }),
        c({ id: "b", due_date: "2027-02-10" }),
        c({ id: "c", due_date: "2027-01-10", status: "vencido" }),
      ],
    });
    expect(p.alvos.map((a) => [a.dueDate, a.chargeId])).toEqual([
      ["2027-01-10", "c"],
      ["2027-02-10", "b"],
      ["2027-03-10", null],
      ["2027-04-10", null],
      ["2027-05-10", null],
      ["2027-06-10", null],
    ]);
  });

  it("nunca_toca_em_paga_cancelada_taxa_ou_produto", () => {
    const p = planejarBaixaDeMeses({
      ...base,
      meses: 2,
      cobrancas: [
        c({ id: "a", due_date: "2026-12-10", status: "pago" }),
        c({ id: "t", due_date: "2026-12-11", description: "Taxa de matrícula" }),
        c({ id: "p", due_date: "2026-12-12", product_id: "x" }),
        c({ id: "k", due_date: "2027-01-10", status: "cancelado" }),
      ],
    });
    expect(p.alvos.map((a) => a.chargeId)).toEqual([null, null]);
    // continua depois do ÚLTIMO vencimento de mensalidade (inclui a cancelada, como o gerador faz): fev e mar
    expect(p.alvos.map((a) => a.dueDate)).toEqual(["2027-02-10", "2027-03-10"]);
  });

  it("dia_31_cai_no_ultimo_dia_do_mes_e_volta", () => {
    const p = planejarBaixaDeMeses({ diaVencimento: 31, valorMensal: 100, meses: 3, cobrancas: [c({ id: "a", due_date: "2027-01-31", status: "pago" })] });
    expect(p.alvos.map((a) => a.dueDate)).toEqual(["2027-02-28", "2027-03-31", "2027-04-30"]);
  });

  it("para_no_fim_da_matricula_e_conta_os_meses_cortados", () => {
    const p = planejarBaixaDeMeses({ ...base, meses: 6, fimDaMatricula: "2027-03-31", cobrancas: [c({ id: "a", due_date: "2026-12-10", status: "pago" })] });
    expect(p.alvos.map((a) => a.dueDate)).toEqual(["2027-01-10", "2027-02-10", "2027-03-10"]);
    expect(p.cortadosPeloFim).toBe(3);
  });

  it("mais_cobrancas_abertas_que_o_pedido_baixa_so_as_mais_antigas", () => {
    const p = planejarBaixaDeMeses({
      ...base,
      meses: 2,
      cobrancas: [c({ id: "1", due_date: "2027-01-10" }), c({ id: "2", due_date: "2027-02-10" }), c({ id: "3", due_date: "2027-03-10" })],
    });
    expect(p.alvos.map((a) => a.chargeId)).toEqual(["1", "2"]);
  });

  it.each([0, 13, 1.5, Number.NaN, "6" as unknown as number])("recusa_quantidade_invalida_%s", (meses) => {
    expect(() => planejarBaixaDeMeses({ ...base, meses, cobrancas: [c({ id: "a", due_date: "2026-12-10" })] })).toThrow(BaixaAntecipadaError);
  });

  it("aceita_o_maximo_de_12", () => {
    const p = planejarBaixaDeMeses({ ...base, meses: MESES_MAXIMO, cobrancas: [c({ id: "a", due_date: "2026-12-10", status: "pago" })] });
    expect(p.alvos).toHaveLength(12);
    expect(p.alvos.at(-1)?.dueDate).toBe("2027-12-10");
  });

  it("recusa_cortesia_sem_valor_e_matricula_sem_1a_cobranca", () => {
    expect(() => planejarBaixaDeMeses({ ...base, valorMensal: 0, meses: 6, cobrancas: [c({ id: "a", due_date: "2026-12-10" })] })).toThrow(/cortesia/);
    expect(() => planejarBaixaDeMeses({ ...base, meses: 6, cobrancas: [] })).toThrow(/primeira cobrança/);
  });

  it("recusa_tudo_se_algum_mes_esta_em_pix_unico_ou_no_qr_do_pix_automatico", () => {
    expect(() => planejarBaixaDeMeses({ ...base, meses: 2, cobrancas: [c({ id: "a", due_date: "2027-01-10", em_grupo: true })] })).toThrow(/PIX único/);
    expect(() => planejarBaixaDeMeses({ ...base, meses: 2, cobrancas: [c({ id: "a", due_date: "2027-01-10", notes: "pix-automatico:abc" })] })).toThrow(/Pix Automático/);
  });

  it("total_em_centavos_e_assinatura_distingue_existente_de_novo", () => {
    const alvos = [
      { dueDate: "2027-01-10", chargeId: "x", amount: 0.1 },
      { dueDate: "2027-02-10", chargeId: null, amount: 0.2 },
    ];
    expect(totalDosAlvos(alvos)).toBe(0.3);
    expect(assinaturaDosAlvos(alvos)).toBe("2027-01-10:x|2027-02-10:novo");
  });
});
