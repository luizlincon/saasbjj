import { describe, expect, it } from "vitest";
import {
  cac,
  inadimplencia,
  ltv,
  mrr,
  ocupacaoPorTurma,
  permanenciaMedia,
  presencaPorDiaDaSemana,
  resumoExperimentais,
  resumoFrequencia,
  retencao90,
  serieMensal,
  sinal,
  somarDias,
  somarMeses,
  ticketMedio,
  ultimosMeses,
  type AlunoCeo,
  type CobrancaCeo,
  type MatriculaCeo,
  type PresencaCeo,
} from "./ceo";

const HOJE = "2026-11-20";

let seq = 0;
const mat = (o: Partial<MatriculaCeo> & { student_id: string }): MatriculaCeo => ({
  id: `m${++seq}`,
  plan_id: "p1",
  status: "ativa",
  monthly_amount: 200,
  start_date: "2026-06-01",
  end_date: null,
  updated_at: "2026-06-01T12:00:00Z",
  ...o,
});

describe("datas", () => {
  it("soma dias e meses atravessando virada de ano", () => {
    expect(somarDias("2026-12-30", 3)).toBe("2027-01-02");
    expect(somarMeses("2026-11", -11)).toBe("2025-12");
    expect(ultimosMeses(HOJE, 3)).toEqual(["2026-09", "2026-10", "2026-11"]);
  });
});

describe("MRR e ticket", () => {
  const lista = [mat({ student_id: "a" }), mat({ student_id: "b", monthly_amount: "150.50" }), mat({ student_id: "c", status: "pendente" }), mat({ student_id: "d", status: "cancelada", end_date: "2026-10-01" })];
  it("só soma matrícula ativa", () => {
    expect(mrr(lista)).toBe(350.5);
    expect(ticketMedio(lista)).toBe(175.25);
  });
  it("sem matrícula não divide por zero", () => expect(ticketMedio([])).toBe(0));
  it("cortesia (valor zero) fica fora do ticket: é o que quem paga deixa em média", () => {
    expect(ticketMedio([mat({ student_id: "a", monthly_amount: 200 }), mat({ student_id: "b", monthly_amount: 0 })])).toBe(200);
  });
});

describe("série mensal e churn", () => {
  const lista = [
    mat({ student_id: "a", start_date: "2026-08-10" }),
    mat({ student_id: "b", start_date: "2026-08-10", status: "cancelada", end_date: "2026-10-15" }),
    mat({ student_id: "c", start_date: "2026-09-05" }),
    mat({ student_id: "d", start_date: "2026-10-20", status: "encerrada", end_date: null, updated_at: "2026-10-25T15:00:00Z" }),
    mat({ student_id: "e", start_date: "2026-11-02" }),
    mat({ student_id: "f", start_date: "2026-11-03", status: "pendente" }),
  ];
  const serie = serieMensal(lista, [], HOJE, 3);
  it("entradas, saídas e ativos por mês", () => {
    const out = serie.find((p) => p.mes === "2026-10")!;
    expect(out.novos).toBe(1); // d
    expect(out.saidas).toBe(2); // b e d
    expect(out.ativos).toBe(1 + 1); // a, c (b e d já saíram em 31/10)
    const nov = serie.find((p) => p.mes === "2026-11")!;
    expect(nov.novos).toBe(1); // e; f é pendente
    expect(nov.saidas).toBe(0);
  });
  it("churn conta só saída de quem já estava no ar no 1º dia do mês", () => {
    const out = serie.find((p) => p.mes === "2026-10")!;
    // base 1º/10 = a, b, c (3); saíram da base: b (d entrou e saiu no mês) => 1/3
    expect(out.churn).toBe(33.3);
    expect(serie.find((p) => p.mes === "2026-11")!.churn).toBe(0);
  });
});

describe("recebido por mês", () => {
  it("usa o dia do pagamento (Brasília), não o vencimento", () => {
    const s = serieMensal([], [
      { amount: 100, due_date: "2026-10-28", status: "pago", student_id: "a", enrollment_id: null, paid_at: "2026-11-02T14:00:00Z" },
      { amount: 50, due_date: "2026-11-05", status: "pendente", student_id: "b", enrollment_id: null, paid_at: null },
    ], HOJE, 2);
    expect(s.find((p) => p.mes === "2026-11")!.recebido).toBe(100);
    expect(s.find((p) => p.mes === "2026-10")!.recebido).toBe(0);
  });
});

describe("retenção e permanência", () => {
  const lista = [
    mat({ student_id: "a", start_date: "2026-05-01" }), // retido
    mat({ student_id: "b", start_date: "2026-05-01", status: "cancelada", end_date: "2026-05-20" }), // saiu aos 19 dias
    mat({ student_id: "c", start_date: "2026-05-01", status: "cancelada", end_date: "2026-08-15" }), // saiu aos 106 dias
    mat({ student_id: "d", start_date: "2026-11-01" }), // fora da coorte
  ];
  it("coorte de 90 dias", () => {
    expect(retencao90(lista, HOJE)).toEqual({ coorte: 3, retidos: 2, taxa: 66.7 });
  });
  it("sem coorte não inventa taxa", () => expect(retencao90([lista[3]!], HOJE).taxa).toBeNull());
  it("permanência média em meses e LTV", () => {
    const p = permanenciaMedia([mat({ student_id: "a", start_date: "2026-09-21" }), mat({ student_id: "b", start_date: "2026-05-24", status: "cancelada", end_date: "2026-08-22" })], HOJE);
    expect(p).toBe(2.5); // (60 + 90) / 2 / 30
    expect(ltv(200, p)).toBe(500);
    expect(ltv(200, null)).toBeNull();
  });
});

describe("frequência", () => {
  const alunos: AlunoCeo[] = ["a", "b", "c", "d", "e"].map((id) => ({ id, status: "ativo", belt: "branca", full_name: `Aluno ${id}` }));
  const matriculas = alunos.map((a) => mat({ student_id: a.id, start_date: a.id === "e" ? "2026-11-10" : "2026-06-01" }));
  const dias = (id: string, n: number): PresencaCeo[] => Array.from({ length: n }, (_, i) => ({ student_id: id, attended_on: somarDias(HOJE, -i), class_id: "t1" }));
  const presencas = [...dias("a", 12), ...dias("b", 8), ...dias("c", 3), ...dias("e", 1)]; // d não treinou
  const r = resumoFrequencia(alunos, matriculas, presencas, HOJE);
  it("ignora quem entrou há menos de 4 semanas", () => expect(r.base).toBe(4));
  it("média semanal e faixas", () => {
    expect(r.mediaSemanal).toBe(poucas((12 + 8 + 3 + 0) / 4 / 4));
    expect(r.faixas.map((f) => f.alunos)).toEqual([1, 1, 0, 1, 1]); // d, c(0,75), -, b(2), a(3)
  });
  it("lista de risco: quem sumiu primeiro", () => {
    expect(r.totalEmRisco).toBe(2);
    expect(r.emRisco[0]).toMatchObject({ id: "d", porSemana: 0, diasSemTreinar: null });
    expect(r.emRisco[1]).toMatchObject({ id: "c", diasSemTreinar: 0 });
  });
  it("presença por dia da semana usa a média, não o total", () => {
    const sem = presencaPorDiaDaSemana(dias("a", 28), HOJE);
    expect(sem).toEqual([1, 1, 1, 1, 1, 1, 1]);
  });
});
const poucas = (n: number) => Math.round(n * 10) / 10;

describe("inadimplência", () => {
  const cobrancas = [
    { amount: 100, due_date: "2026-11-05", status: "pago", student_id: "a", enrollment_id: null, paid_at: "2026-11-05T12:00:00Z" },
    { amount: 100, due_date: "2026-11-10", status: "vencido", student_id: "b", enrollment_id: null, paid_at: null },
    { amount: 100, due_date: "2026-11-12", status: "pendente", student_id: "c", enrollment_id: null, paid_at: null }, // pendente vencida
    { amount: 100, due_date: "2026-11-28", status: "pendente", student_id: "d", enrollment_id: null, paid_at: null },
    { amount: 100, due_date: "2026-11-01", status: "cancelado", student_id: "e", enrollment_id: null, paid_at: null },
  ];
  it("taxa pelo valor e pelos alunos", () => {
    const r = inadimplencia(cobrancas, 10, HOJE);
    expect(r).toMatchObject({ taxaValor: 50, taxaAlunos: 20, alunosEmAtraso: 2, vencidoTotal: 200 });
  });
  it("sem previsão a taxa é nula", () => expect(inadimplencia([], 0, HOJE)).toMatchObject({ taxaValor: null, taxaAlunos: null }));
});

describe("aula experimental e CAC", () => {
  const aulas = [
    { status: "compareceu", data: "2026-11-01" },
    { status: "matriculou", data: "2026-11-02" },
    { status: "faltou", data: "2026-11-03" },
    { status: "agendada", data: "2026-11-25" },
    { status: "cancelada", data: "2026-11-04" },
    { status: "faltou", data: "2026-05-01" }, // fora dos 90 dias
  ];
  it("comparecimento e conversão", () => {
    expect(resumoExperimentais(aulas, HOJE)).toMatchObject({ fechadas: 3, compareceram: 2, faltaram: 1, matricularam: 1, comparecimento: 66.7, conversao: 50 });
  });
  it("CAC só com investimento e alunos novos", () => {
    expect(cac(900, 6)).toBe(150);
    expect(cac(null, 6)).toBeNull();
    expect(cac(900, 0)).toBeNull();
  });
});

describe("ocupação das turmas", () => {
  const turmas = [
    { id: "t1", name: "Manhã", start_time: "07:00:00", weekdays: [1, 3] },
    { id: "t2", name: "Noite", start_time: "19:30:00", weekdays: [2] },
    { id: "t3", name: "Sem aula", start_time: "12:00:00", weekdays: [5] },
  ];
  const pres: PresencaCeo[] = [
    ...["a", "b", "c", "d"].map((s) => ({ student_id: s, attended_on: "2026-11-16", class_id: "t1" })),
    ...["a", "b"].map((s) => ({ student_id: s, attended_on: "2026-11-18", class_id: "t1" })),
    { student_id: "a", attended_on: "2026-11-17", class_id: "t2" },
  ];
  it("média por aula sobre a capacidade e esconde turma sem chamada", () => {
    const r = ocupacaoPorTurma(turmas, pres, HOJE, 10);
    expect(r.map((t) => t.id)).toEqual(["t1", "t2"]);
    expect(r[0]).toMatchObject({ aulas: 2, media: 3, ocupacao: 30, horario: "07:00" });
    expect(r[1]).toMatchObject({ aulas: 1, media: 1, ocupacao: 10 });
  });
});

describe("semáforo", () => {
  it("menor é melhor (churn) e maior é melhor (retenção)", () => {
    expect(sinal(4, { bom: 5, atencao: 7, menorMelhor: true })).toBe("bom");
    expect(sinal(6, { bom: 5, atencao: 7, menorMelhor: true })).toBe("atencao");
    expect(sinal(9, { bom: 5, atencao: 7, menorMelhor: true })).toBe("ruim");
    expect(sinal(80, { bom: 70, atencao: 55 })).toBe("bom");
    expect(sinal(40, { bom: 70, atencao: 55 })).toBe("ruim");
    expect(sinal(null, { bom: 70, atencao: 55 })).toBe("neutro");
  });
});
