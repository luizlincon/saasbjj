import { describe, expect, it } from "vitest";
import { alunosEmAtraso, contarAlunos, ehVencida, resumoFinanceiro, type CobrancaPainel } from "./painel";
import { periodoDoAno, periodoDoMesAnterior, periodoPersonalizado } from "./periodo";

const HOJE = "2026-11-07";
const c = (due_date: string, status: string, amount: number | string = 100): CobrancaPainel => ({ amount, due_date, status });

describe("contarAlunos", () => {
  it("ativos_inclui_inadimplentes_mas_nao_suspensos_nem_inativos", () => {
    const r = contarAlunos([
      { status: "ativo" },
      { status: "ativo" },
      { status: "inadimplente" },
      { status: "suspenso" },
      { status: "inativo" },
      { status: "cancelado" },
    ]);
    expect(r).toEqual({ ativos: 3, inadimplentes: 1 });
  });
  it("lista_vazia", () => expect(contarAlunos([])).toEqual({ ativos: 0, inadimplentes: 0 }));
});

describe("ehVencida", () => {
  it("vencido_ou_pendente_com_data_passada", () => {
    expect(ehVencida(c("2026-11-01", "vencido"), HOJE)).toBe(true);
    expect(ehVencida(c("2026-11-06", "pendente"), HOJE)).toBe(true);
  });
  it("pendente_que_vence_hoje_ainda_nao_esta_vencida", () => {
    expect(ehVencida(c("2026-11-07", "pendente"), HOJE)).toBe(false);
    expect(ehVencida(c("2026-11-10", "pendente"), HOJE)).toBe(false);
  });
  it("paga_nunca_e_vencida", () => expect(ehVencida(c("2026-10-01", "pago"), HOJE)).toBe(false));
});

describe("resumoFinanceiro no mes atual (padrao)", () => {
  it("o_caso_do_painel_de_hoje_130_a_vencer_dia_10", () => {
    const r = resumoFinanceiro([c("2026-11-10", "pendente", 130)], HOJE);
    expect(r).toEqual({ receita: 130, recebido: 0, aVencer: 130, vencidoPeriodo: 0, vencidoTotal: 0 });
  });

  it("as_contas_fecham_no_periodo", () => {
    const r = resumoFinanceiro(
      [c("2026-11-03", "pago", 200), c("2026-11-20", "pendente", 150), c("2026-11-02", "vencido", 80), c("2026-11-05", "pendente", 70)],
      HOJE,
    );
    expect(r.recebido).toBe(200);
    expect(r.aVencer).toBe(150);
    expect(r.vencidoPeriodo).toBe(150); // 80 vencido + 70 pendente com data passada
    expect(r.receita).toBe(r.recebido + r.aVencer + r.vencidoPeriodo);
    expect(r.receita).toBe(500);
  });

  it("divida_de_meses_anteriores_entra_so_no_vencido_total", () => {
    const r = resumoFinanceiro([c("2026-09-10", "vencido", 130), c("2026-11-10", "pendente", 130)], HOJE);
    expect(r.vencidoTotal).toBe(130);
    expect(r.vencidoPeriodo).toBe(0);
    expect(r.receita).toBe(130);
  });

  it("cancelada_e_estornada_nao_contam_em_nada", () => {
    const r = resumoFinanceiro([c("2026-11-10", "cancelado", 130), c("2026-11-12", "estornado", 90)], HOJE);
    expect(r).toEqual({ receita: 0, recebido: 0, aVencer: 0, vencidoPeriodo: 0, vencidoTotal: 0 });
  });

  it("cobranca_de_outro_mes_nao_entra", () => {
    const r = resumoFinanceiro([c("2026-12-05", "pendente", 130)], HOJE);
    expect(r.receita).toBe(0);
    expect(r.aVencer).toBe(0);
  });

  it("centavos_nao_acumulam_erro_de_ponto_flutuante", () => {
    const r = resumoFinanceiro([c("2026-11-10", "pendente", "0.10"), c("2026-11-11", "pendente", "0.20")], HOJE);
    expect(r.aVencer).toBe(0.3);
  });

  it("sem_cobrancas_tudo_zero", () => {
    expect(resumoFinanceiro([], HOJE)).toEqual({ receita: 0, recebido: 0, aVencer: 0, vencidoPeriodo: 0, vencidoTotal: 0 });
  });
});

describe("resumoFinanceiro com outros periodos", () => {
  const cobrancas = [
    c("2026-10-05", "pago", 130),
    c("2026-10-20", "vencido", 130), // outubro nao pago
    c("2026-11-10", "pendente", 130),
    c("2026-11-03", "pago", 150),
    c("2026-12-05", "pendente", 130),
    c("2025-12-05", "pago", 99), // ano passado
  ];

  it("mes_anterior_mostra_so_outubro_e_tudo_que_nao_foi_pago_ja_esta_vencido", () => {
    const r = resumoFinanceiro(cobrancas, HOJE, periodoDoMesAnterior(HOJE));
    expect(r.recebido).toBe(130);
    expect(r.aVencer).toBe(0);
    expect(r.vencidoPeriodo).toBe(130);
    expect(r.receita).toBe(260);
    expect(r.vencidoTotal).toBe(130); // a divida total continua sendo a de outubro
  });

  it("ano_soma_o_ano_inteiro_inclusive_o_que_ainda_vai_vencer", () => {
    const r = resumoFinanceiro(cobrancas, HOJE, periodoDoAno(HOJE));
    expect(r.recebido).toBe(130 + 150);
    expect(r.aVencer).toBe(130 + 130); // 10/11 e 05/12
    expect(r.vencidoPeriodo).toBe(130);
    expect(r.receita).toBe(280 + 260 + 130);
  });

  it("personalizado_vale_nas_duas_pontas_inclusive", () => {
    const r = resumoFinanceiro(cobrancas, HOJE, periodoPersonalizado("2026-10-20", "2026-11-03")!);
    expect(r.vencidoPeriodo).toBe(130); // 20/10
    expect(r.recebido).toBe(150); // 03/11
    expect(r.aVencer).toBe(0); // 10/11 fica de fora
  });

  it("periodo_futuro_so_tem_a_vencer", () => {
    const r = resumoFinanceiro(cobrancas, HOJE, periodoPersonalizado("2026-12-01", "2026-12-31")!);
    expect(r).toMatchObject({ aVencer: 130, recebido: 0, vencidoPeriodo: 0, receita: 130 });
  });
});

describe("alunosEmAtraso", () => {
  const hoje = "2026-12-07";
  it("conta alunos distintos com cobrança vencida ou pendente já passada do vencimento", () => {
    const n = alunosEmAtraso(
      [
        { amount: 130, due_date: "2026-11-20", status: "vencido", student_id: "a" },
        { amount: 90, due_date: "2026-12-05", status: "pendente", student_id: "b" },
        { amount: 90, due_date: "2026-12-05", status: "pendente", student_id: "c" },
        { amount: 90, due_date: "2026-11-05", status: "vencido", student_id: "c" },
      ],
      hoje,
    );
    expect(n).toBe(3);
  });
  it("não conta pago, cancelado, a vencer (hoje em diante) nem cobrança sem aluno", () => {
    expect(
      alunosEmAtraso(
        [
          { amount: 90, due_date: "2026-12-01", status: "pago", student_id: "a" },
          { amount: 90, due_date: "2026-12-01", status: "cancelado", student_id: "b" },
          { amount: 90, due_date: "2026-12-07", status: "pendente", student_id: "c" },
          { amount: 90, due_date: "2026-12-01", status: "vencido", student_id: null },
        ],
        hoje,
      ),
    ).toBe(0);
  });
});
