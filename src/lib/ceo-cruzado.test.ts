import { describe, expect, it } from "vitest";
import {
  anexarHistorico,
  cobrancasValidas,
  inadimplencia,
  maturidade,
  resumoCadastros,
  riscoCruzado,
  saudeDosDados,
  serieMensal,
  somarDias,
  ultimasSaidas,
  type AlunoCeo,
  type CobrancaCeo,
  type MatriculaCeo,
  type PresencaCeo,
} from "./ceo";

const HOJE = "2026-11-21";

let n = 0;
const mat = (o: Partial<MatriculaCeo> & { student_id: string }): MatriculaCeo => ({
  id: `m${++n}`,
  plan_id: "p1",
  status: "ativa",
  monthly_amount: 200,
  start_date: "2026-08-01",
  end_date: null,
  updated_at: "2026-08-01T12:00:00Z",
  ...o,
});
const aluno = (id: string, status = "ativo"): AlunoCeo => ({ id, status, belt: "branca", full_name: `Aluno ${id}` });
const cob = (o: Partial<CobrancaCeo> & { student_id: string }): CobrancaCeo => ({
  amount: 100,
  due_date: "2026-11-10",
  status: "vencido",
  enrollment_id: null,
  paid_at: null,
  ...o,
});
const treinos = (id: string, qtd: number): PresencaCeo[] => Array.from({ length: qtd }, (_, i) => ({ student_id: id, attended_on: somarDias(HOJE, -i), class_id: "t1" }));

describe("cancelamento: dia vem de matricula_cancelamentos, não de updated_at", () => {
  // O cancelamento muda status mas NÃO preenche end_date; updated_at anda a cada reajuste.
  const m = mat({ student_id: "a", status: "cancelada", start_date: "2026-08-01", updated_at: "2026-11-20T12:00:00Z" });
  it("usa o dia do registro de cancelamento (Brasília)", () => {
    const [r] = anexarHistorico([m], [{ enrollment_id: m.id, cancelado_em: "2026-10-05T02:30:00Z", motivo: null }], []);
    expect(r!.end_date).toBe("2026-10-04"); // 23h30 do dia 4 em Brasília
  });
  it("sem registro cai em end_date e depois em updated_at", () => {
    const [r] = anexarHistorico([m], [], []);
    expect(r!.end_date).toBeNull(); // o fallback de updated_at fica em diaDeSaida
    const s = serieMensal([r!], [], HOJE, 2);
    expect(s.find((p) => p.mes === "2026-11")!.saidas).toBe(1);
  });
  it("cancelamento de outra matrícula não vaza para a ativa", () => {
    const ativa = mat({ student_id: "a" });
    const [r] = anexarHistorico([ativa], [{ enrollment_id: "outra", cancelado_em: "2026-10-05T12:00:00Z", motivo: null }], []);
    expect(r!.end_date).toBeNull();
  });
});

describe("pausa (trava) não é saída nem conta como ativa", () => {
  it("fica fora dos ativos do mês e volta quando destravada", () => {
    const m = mat({ student_id: "a", start_date: "2026-08-01" });
    const [t] = anexarHistorico([m], [], [{ enrollment_id: m.id, travada_em: "2026-10-10T12:00:00Z", destravada_em: "2026-11-05T12:00:00Z" }]);
    const s = serieMensal([t!], [], HOJE, 3);
    expect(s.find((p) => p.mes === "2026-09")!.ativos).toBe(1);
    expect(s.find((p) => p.mes === "2026-10")!.ativos).toBe(0); // travada no fim do mês
    expect(s.find((p) => p.mes === "2026-10")!.saidas).toBe(0); // pausa não é saída
    expect(s.find((p) => p.mes === "2026-11")!.ativos).toBe(1);
  });
});

describe("atraso: cadastro não finalizado não é inadimplência", () => {
  const ms = [mat({ student_id: "a" }), mat({ student_id: "b", status: "pendente" })];
  const cobrancas = [
    cob({ student_id: "a", enrollment_id: ms[0]!.id, due_date: "2026-11-10" }),
    cob({ student_id: "b", enrollment_id: ms[1]!.id, due_date: "2026-11-05" }),
    cob({ student_id: "a", enrollment_id: ms[0]!.id, due_date: "2026-11-28", status: "pendente" }),
  ];
  it("tira as cobranças de matrícula pendente", () => {
    expect(cobrancasValidas(cobrancas, ms)).toHaveLength(2);
    const r = inadimplencia(cobrancasValidas(cobrancas, ms), 1, HOJE);
    expect(r).toMatchObject({ alunosEmAtraso: 1, taxaAlunos: 100, vencidoTotal: 100, taxaValor: 50 });
  });
  it("a dívida de matrícula cancelada continua contando (o dinheiro ainda é devido)", () => {
    const canc = mat({ student_id: "c", status: "cancelada" });
    const r = inadimplencia(cobrancasValidas([cob({ student_id: "c", enrollment_id: canc.id })], [canc]), 0, HOJE);
    expect(r.alunosEmAtraso).toBe(1);
    expect(r.vencidoTotal).toBe(100);
  });
});

describe("risco cruzado: atraso x frequência", () => {
  const alunos = ["a", "b", "c", "d", "e"].map((id) => aluno(id));
  const ms = alunos.map((a) => mat({ student_id: a.id, start_date: a.id === "e" ? "2026-11-10" : "2026-08-01", monthly_amount: 100 }));
  const cobrancas = [
    cob({ student_id: "a", due_date: "2026-11-01" }), // atrasado
    cob({ student_id: "b", due_date: "2026-11-15" }), // atrasado
    cob({ student_id: "e", due_date: "2026-11-15" }), // atrasado, mas recém-chegado
  ];
  // a: pouco treino + atraso (dois sinais); b: atraso mas treina bem; c: pouco treino em dia; d: ok; e: recém-chegado
  const presencas = [...treinos("a", 2), ...treinos("b", 12), ...treinos("c", 3), ...treinos("d", 12)];
  const r = riscoCruzado(alunos, ms, cobrancas, presencas, HOJE);
  it("quem tem os dois sinais vai primeiro", () => {
    expect(r.lista.map((x) => x.id).sort()).toEqual(["a", "b", "c", "e"]);
    expect(r.lista[0]).toMatchObject({ id: "a", atraso: true, baixaFrequencia: true, diasAtraso: 20 });
    expect(r.comDoisSinais).toBe(1);
  });
  it("recém-chegado em atraso aparece, mas sem acusar baixa frequência", () => {
    expect(r.lista.find((x) => x.id === "e")).toMatchObject({ atraso: true, baixaFrequencia: false, porSemana: null });
  });
  it("aluno que treina e está em dia não aparece; mensalidade em jogo soma os em risco", () => {
    expect(r.lista.some((x) => x.id === "d")).toBe(false);
    expect(r.total).toBe(4);
    expect(r.mrrEmRisco).toBe(400);
  });
  it("matrícula cancelada não entra no risco", () => {
    const canc = [mat({ student_id: "a", status: "cancelada" })];
    expect(riscoCruzado([aluno("a")], canc, [cob({ student_id: "a" })], [], HOJE).total).toBe(0);
  });
});

describe("últimas saídas", () => {
  it("traz tempo de casa, plano, valor e motivo, mais recentes primeiro", () => {
    const m1 = mat({ student_id: "a", status: "cancelada", start_date: "2026-09-01", monthly_amount: 150 });
    const m2 = mat({ student_id: "b", status: "cancelada", start_date: "2026-06-01" });
    const r = ultimasSaidas(
      [m1, m2],
      [
        { enrollment_id: m1.id, cancelado_em: "2026-11-20T15:00:00Z", motivo: "  mudou de cidade " },
        { enrollment_id: m2.id, cancelado_em: "2026-10-01T15:00:00Z", motivo: null },
        { enrollment_id: "apagada", cancelado_em: "2026-11-21T15:00:00Z", motivo: null },
      ],
      [aluno("a"), aluno("b")],
      new Map([["p1", "Guerreiro"]]),
    );
    expect(r.map((x) => x.aluno)).toEqual(["Aluno a", "Aluno b"]);
    expect(r[0]).toMatchObject({ plano: "Guerreiro", diasDeCasa: 80, mensalidade: 150, motivo: "mudou de cidade" });
    expect(r[1]!.motivo).toBeNull();
  });
});

describe("cadastros pendentes e pausas", () => {
  it("conta o potencial parado e a pausa em aberto", () => {
    const r = resumoCadastros([mat({ student_id: "a", status: "pendente", start_date: "2026-11-11", monthly_amount: 130 }), mat({ student_id: "b", status: "suspensa", monthly_amount: 200 }), mat({ student_id: "c" })], HOJE);
    expect(r).toEqual({ pendentes: 1, potencial: 130, maisAntigo: 10, travadas: 1, mrrTravado: 200 });
  });
});

describe("saúde dos dados", () => {
  it("base consistente não gera alerta", () => {
    expect(saudeDosDados([aluno("a")], [mat({ student_id: "a" })], [], [], HOJE)).toEqual([]);
  });
  it("aponta cada inconsistência", () => {
    const m = mat({ student_id: "x", status: "pendente" });
    const canc = mat({ student_id: "y", status: "cancelada" });
    const dup1 = mat({ student_id: "z" });
    const dup2 = mat({ student_id: "z" });
    const alertas = saudeDosDados(
      [aluno("a"), aluno("solto", "inativo"), aluno("x"), aluno("y", "inativo"), aluno("z"), aluno("w", "inativo"), aluno("t")],
      [mat({ student_id: "w" }), m, canc, dup1, dup2],
      [cob({ student_id: "x", enrollment_id: m.id }), cob({ student_id: "y", enrollment_id: canc.id })],
      [],
      HOJE,
    );
    const chaves = alertas.map((a) => a.chave);
    expect(chaves).toEqual(expect.arrayContaining(["aluno-sem-matricula-ativa", "matricula-ativa-aluno-inativo", "aluno-sem-matricula", "vencida-de-cadastro-pendente", "divida-de-matricula-cancelada", "duas-matriculas-ativas"]));
    expect(alertas.find((a) => a.chave === "aluno-sem-matricula-ativa")!.quantidade).toBe(3); // a, x, t
    expect(alertas.find((a) => a.chave === "aluno-sem-matricula")!.quantidade).toBe(3); // a, solto, t (tem matrícula: x, y, z, w)
  });
  it("avisa quando quase não há presença registrada", () => {
    const alunos = Array.from({ length: 12 }, (_, i) => aluno(`s${i}`));
    const ms = alunos.map((a) => mat({ student_id: a.id }));
    const a = saudeDosDados(alunos, ms, [], treinos("s0", 1), HOJE);
    expect(a.map((x) => x.chave)).toEqual(["poucas-presencas"]);
    expect(saudeDosDados(alunos, ms, [], alunos.flatMap((x) => treinos(x.id, 3)), HOJE)).toEqual([]);
  });
});

describe("maturidade do histórico", () => {
  it("diz desde quando cada indicador tem base", () => {
    const r = maturidade([mat({ student_id: "a", start_date: "2026-11-01" }), mat({ student_id: "b", start_date: "2026-11-03", status: "pendente" })], HOJE);
    expect(r).toEqual({ primeiraMatricula: "2026-11-01", diasDeHistorico: 20, churnDesde: "2026-12-01", frequenciaDesde: "2026-11-29", retencaoDesde: "2027-01-30" });
  });
  it("sem matrícula não inventa data", () => {
    expect(maturidade([], HOJE).primeiraMatricula).toBeNull();
  });
});
