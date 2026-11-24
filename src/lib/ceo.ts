import { hojeISO } from "./format";
import { resumoFinanceiro, ehVencida, type CobrancaPainel } from "./painel";
import { periodoDoMes } from "./periodo";

/**
 * Contas do painel do CEO (visão executiva). Funções puras: recebem as linhas já lidas do banco e a data de hoje
 * (Brasília, `YYYY-MM-DD`) e devolvem números prontos para a tela. Nada aqui lê banco nem relógio.
 *
 * Definições (as mesmas que a tela mostra em cada cartão):
 *  - Matrícula "no ar" = começou, não saiu e não está travada (pausa); `pendente` nunca conta (ainda não pagou);
 *  - Saída = matrícula `cancelada` ou `encerrada`; a data é `end_date`, ou o dia de `updated_at` quando não há fim;
 *  - MRR = soma do valor mensal das matrículas `ativa` (o valor guardado já é o mensal, em qualquer ciclo);
 *  - Churn do mês = saídas do mês ÷ matrículas no ar no 1º dia do mês.
 */

export interface AlunoCeo {
  id: string;
  status: string;
  belt: string;
  full_name: string;
}
export interface MatriculaCeo {
  id: string;
  student_id: string;
  plan_id: string;
  status: string;
  monthly_amount: number | string;
  start_date: string;
  end_date: string | null;
  updated_at: string;
  /** Pausas (trava de matrícula) já fechadas ou em aberto, preenchidas por `anexarHistorico`. */
  travas?: { de: string; ate: string | null }[];
}
export interface CobrancaCeo extends CobrancaPainel {
  student_id: string;
  enrollment_id: string | null;
  paid_at: string | null;
}
export interface CancelamentoCeo {
  enrollment_id: string;
  cancelado_em: string;
  motivo: string | null;
}
export interface TravaCeo {
  enrollment_id: string;
  travada_em: string;
  destravada_em: string | null;
}
export interface PresencaCeo {
  student_id: string;
  attended_on: string;
  class_id: string | null;
}
export interface TurmaCeo {
  id: string;
  name: string;
  start_time: string;
  weekdays: number[];
}
export interface ExperimentalCeo {
  status: string;
  data: string;
}

/* ---------- datas ---------- */

const dois = (n: number) => String(n).padStart(2, "0");

function partes(iso: string): [number, number, number] {
  const [a, m, d] = iso.split("-").map(Number);
  return [a as number, m as number, d as number];
}

export function somarDias(iso: string, dias: number): string {
  const [a, m, d] = partes(iso);
  const t = new Date(Date.UTC(a, m - 1, d + dias));
  return `${t.getUTCFullYear()}-${dois(t.getUTCMonth() + 1)}-${dois(t.getUTCDate())}`;
}

/** `YYYY-MM` deslocado em `n` meses (n pode ser negativo). */
export function somarMeses(mes: string, n: number): string {
  const [a, m] = mes.split("-").map(Number) as [number, number];
  const t = new Date(Date.UTC(a, m - 1 + n, 1));
  return `${t.getUTCFullYear()}-${dois(t.getUTCMonth() + 1)}`;
}

/** Os últimos `n` meses terminando no mês de `hoje`, do mais antigo ao atual. */
export function ultimosMeses(hoje: string, n: number): string[] {
  const atual = hoje.slice(0, 7);
  return Array.from({ length: n }, (_, i) => somarMeses(atual, i - (n - 1)));
}

export function diasEntre(de: string, ate: string): number {
  const [a1, m1, d1] = partes(de);
  const [a2, m2, d2] = partes(ate);
  return Math.round((Date.UTC(a2, m2 - 1, d2) - Date.UTC(a1, m1 - 1, d1)) / 86_400_000);
}

export function diaDaSemana(iso: string): number {
  const [a, m, d] = partes(iso);
  return new Date(Date.UTC(a, m - 1, d)).getUTCDay();
}

const inicioDoMes = (mes: string) => `${mes}-01`;
const fimDoMes = (mes: string) => periodoDoMes(`${mes}-01`).fim;

/** Dia (Brasília) de um instante `timestamptz`. */
const diaDe = (ts: string) => hojeISO(new Date(ts));

/* ---------- matrículas ---------- */

const SAIDAS = new Set(["cancelada", "encerrada"]);

/** Dia em que a matrícula saiu, ou `null` se ainda está no ar (ou nunca começou). */
export function diaDeSaida(m: MatriculaCeo): string | null {
  if (!SAIDAS.has(m.status)) return null;
  return m.end_date ?? diaDe(m.updated_at);
}

/**
 * Junta à matrícula o que o sistema guarda à parte: o dia exato do cancelamento (`matricula_cancelamentos`; o cancelamento
 * NÃO preenche `end_date`, e `updated_at` muda a cada reajuste) e as pausas (`matricula_travas`).
 */
export function anexarHistorico(
  matriculas: readonly MatriculaCeo[],
  cancelamentos: readonly CancelamentoCeo[],
  travas: readonly TravaCeo[],
): MatriculaCeo[] {
  const saida = new Map<string, string>();
  for (const c of cancelamentos) {
    const dia = diaDe(c.cancelado_em);
    const atual = saida.get(c.enrollment_id);
    if (!atual || dia > atual) saida.set(c.enrollment_id, dia);
  }
  const pausas = new Map<string, { de: string; ate: string | null }[]>();
  for (const t of travas) {
    const l = pausas.get(t.enrollment_id) ?? [];
    l.push({ de: diaDe(t.travada_em), ate: t.destravada_em ? diaDe(t.destravada_em) : null });
    pausas.set(t.enrollment_id, l);
  }
  return matriculas.map((m) => {
    const dia = SAIDAS.has(m.status) ? saida.get(m.id) : undefined;
    const p = pausas.get(m.id);
    return { ...m, ...(dia ? { end_date: dia } : {}), ...(p ? { travas: p } : {}) };
  });
}

/** Matrícula que já começou (qualquer coisa menos `pendente`). */
const comecou = (m: MatriculaCeo) => m.status !== "pendente";

/** A matrícula estava no ar no dia `dia`? */
function estavaNoAr(m: MatriculaCeo, dia: string): boolean {
  if (!comecou(m) || m.start_date > dia) return false;
  const saida = diaDeSaida(m);
  if (saida !== null && saida <= dia) return false;
  // Matrícula travada (pausa) não está treinando nem pagando: sai da conta do dia, sem contar como saída.
  return !(m.travas ?? []).some((t) => t.de <= dia && (t.ate === null || t.ate > dia));
}

const centavos = (v: number | string) => Math.round(Number(v) * 100) || 0;

export function mrr(matriculas: readonly MatriculaCeo[]): number {
  let total = 0;
  for (const m of matriculas) if (m.status === "ativa") total += centavos(m.monthly_amount);
  return total / 100;
}

export function ticketMedio(matriculas: readonly MatriculaCeo[]): number {
  // Cortesias (valor zero) ficam fora: o ticket é o que quem PAGA deixa em média.
  const ativas = matriculas.filter((m) => m.status === "ativa" && centavos(m.monthly_amount) > 0);
  if (!ativas.length) return 0;
  return mrr(matriculas) / new Set(ativas.map((m) => m.student_id)).size;
}

export interface PontoMensal {
  mes: string;
  novos: number;
  saidas: number;
  /** Matrículas no ar no último dia do mês (ou hoje, no mês atual). */
  ativos: number;
  /** Saídas do mês ÷ no ar no 1º dia do mês, em %. `null` sem base. */
  churn: number | null;
  /** Recebido no mês (cobranças pagas, pelo dia do pagamento). */
  recebido: number;
}

export function serieMensal(
  matriculas: readonly MatriculaCeo[],
  cobrancas: readonly CobrancaCeo[],
  hoje: string,
  quantos = 6,
): PontoMensal[] {
  return ultimosMeses(hoje, quantos).map((mes) => {
    const ini = inicioDoMes(mes);
    const fim = fimDoMes(mes) < hoje ? fimDoMes(mes) : hoje;
    const base = matriculas.filter((m) => estavaNoAr(m, somarDias(ini, -1))).length;
    const novos = matriculas.filter((m) => comecou(m) && m.start_date >= ini && m.start_date <= fim).length;
    const saidasMes = matriculas.filter((m) => {
      const s = diaDeSaida(m);
      return s !== null && s >= ini && s <= fim;
    });
    // Saiu no mês quem já estava no ar antes (a base) ou entrou e saiu dentro do mesmo mês.
    const saidasDaBase = saidasMes.filter((m) => m.start_date < ini).length;
    let recebido = 0;
    for (const c of cobrancas) {
      if (c.status !== "pago") continue;
      const dia = c.paid_at ? diaDe(c.paid_at) : c.due_date;
      if (dia >= ini && dia <= fim) recebido += centavos(c.amount);
    }
    return {
      mes,
      novos,
      saidas: saidasMes.length,
      ativos: matriculas.filter((m) => estavaNoAr(m, fim)).length,
      churn: base > 0 ? Math.round((saidasDaBase / base) * 1000) / 10 : null,
      recebido: recebido / 100,
    };
  });
}

export interface Retencao90 {
  /** Entraram há pelo menos 90 dias. */
  coorte: number;
  /** Dessas, quantas chegaram aos 90 dias no ar. */
  retidos: number;
  /** %. `null` sem coorte. */
  taxa: number | null;
}

export function retencao90(matriculas: readonly MatriculaCeo[], hoje: string): Retencao90 {
  const limite = somarDias(hoje, -90);
  const coorte = matriculas.filter((m) => comecou(m) && m.start_date <= limite);
  const retidos = coorte.filter((m) => {
    const s = diaDeSaida(m);
    return s === null || diasEntre(m.start_date, s) >= 90;
  }).length;
  return { coorte: coorte.length, retidos, taxa: coorte.length ? Math.round((retidos / coorte.length) * 1000) / 10 : null };
}

/** Permanência média em meses (de 30 dias), contando quem ainda está até hoje. `null` sem matrículas. */
export function permanenciaMedia(matriculas: readonly MatriculaCeo[], hoje: string): number | null {
  const lista = matriculas.filter(comecou);
  if (!lista.length) return null;
  const dias = lista.reduce((s, m) => s + Math.max(0, diasEntre(m.start_date, diaDeSaida(m) ?? hoje)), 0);
  return Math.round((dias / lista.length / 30) * 10) / 10;
}

/** Valor de vida do aluno estimado = ticket médio × permanência média. */
export function ltv(ticket: number, permanencia: number | null): number | null {
  return permanencia === null ? null : Math.round(ticket * permanencia * 100) / 100;
}

/* ---------- frequência ---------- */

export const JANELA_FREQUENCIA_DIAS = 28;
export const MINIMO_SEMANAL_SAUDAVEL = 2;

export interface FaixaFrequencia {
  rotulo: string;
  alunos: number;
  /** Faixa de risco (abaixo do mínimo semanal). */
  risco: boolean;
}
export interface AlunoEmRisco {
  id: string;
  nome: string;
  /** Média de treinos por semana nas últimas 4 semanas. */
  porSemana: number;
  /** Dias desde o último treino; `null` se não treinou na janela. */
  diasSemTreinar: number | null;
}
export interface ResumoFrequencia {
  mediaSemanal: number | null;
  /** Alunos considerados (ativos com 4 semanas ou mais de casa). */
  base: number;
  faixas: FaixaFrequencia[];
  emRisco: AlunoEmRisco[];
  totalEmRisco: number;
}

export function resumoFrequencia(
  alunos: readonly AlunoCeo[],
  matriculas: readonly MatriculaCeo[],
  presencas: readonly PresencaCeo[],
  hoje: string,
  maxLista = 12,
): ResumoFrequencia {
  const inicio = somarDias(hoje, -(JANELA_FREQUENCIA_DIAS - 1));
  const porAluno = new Map<string, string[]>();
  for (const p of presencas) {
    if (p.attended_on < inicio || p.attended_on > hoje) continue;
    const l = porAluno.get(p.student_id);
    if (l) l.push(p.attended_on);
    else porAluno.set(p.student_id, [p.attended_on]);
  }
  const desde = new Map<string, string>();
  for (const m of matriculas) {
    if (m.status !== "ativa") continue;
    const atual = desde.get(m.student_id);
    if (!atual || m.start_date < atual) desde.set(m.student_id, m.start_date);
  }
  const semanas = JANELA_FREQUENCIA_DIAS / 7;
  const faixas: FaixaFrequencia[] = [
    { rotulo: "Não treinou", alunos: 0, risco: true },
    { rotulo: "Menos de 1×", alunos: 0, risco: true },
    { rotulo: "1× a 2×", alunos: 0, risco: true },
    { rotulo: "2× a 3×", alunos: 0, risco: false },
    { rotulo: "3× ou mais", alunos: 0, risco: false },
  ];
  const risco: AlunoEmRisco[] = [];
  let total = 0;
  let base = 0;
  for (const a of alunos) {
    const inicioMatricula = desde.get(a.id);
    if (!inicioMatricula || (a.status !== "ativo" && a.status !== "inadimplente")) continue;
    // Quem entrou há menos de 4 semanas ainda não tem janela completa: não entra na conta nem no risco.
    if (diasEntre(inicioMatricula, hoje) < JANELA_FREQUENCIA_DIAS) continue;
    const dias = porAluno.get(a.id) ?? [];
    const semanal = dias.length / semanas;
    base++;
    total += dias.length;
    const i = semanal === 0 ? 0 : semanal < 1 ? 1 : semanal < 2 ? 2 : semanal < 3 ? 3 : 4;
    (faixas[i] as FaixaFrequencia).alunos++;
    if (semanal < MINIMO_SEMANAL_SAUDAVEL) {
      const ultimo = dias.length ? dias.reduce((x, y) => (x > y ? x : y)) : null;
      risco.push({
        id: a.id,
        nome: a.full_name,
        porSemana: Math.round(semanal * 10) / 10,
        diasSemTreinar: ultimo ? diasEntre(ultimo, hoje) : null,
      });
    }
  }
  risco.sort((x, y) => (y.diasSemTreinar ?? 999) - (x.diasSemTreinar ?? 999) || x.porSemana - y.porSemana);
  return {
    mediaSemanal: base ? Math.round((total / base / semanas) * 10) / 10 : null,
    base,
    faixas,
    emRisco: risco.slice(0, maxLista),
    totalEmRisco: risco.length,
  };
}

/** Presenças por dia da semana (média por dia daquele tipo na janela). Índice 0 = domingo. */
export function presencaPorDiaDaSemana(presencas: readonly PresencaCeo[], hoje: string): number[] {
  const inicio = somarDias(hoje, -(JANELA_FREQUENCIA_DIAS - 1));
  const soma = Array(7).fill(0) as number[];
  const dias = Array(7).fill(0) as number[];
  for (let d = inicio; d <= hoje; d = somarDias(d, 1)) dias[diaDaSemana(d)]!++;
  for (const p of presencas) if (p.attended_on >= inicio && p.attended_on <= hoje) soma[diaDaSemana(p.attended_on)]!++;
  return soma.map((s, i) => (dias[i] ? Math.round((s / (dias[i] as number)) * 10) / 10 : 0));
}

/* ---------- financeiro ---------- */

export interface ResumoInadimplencia {
  /** Vencido do mês ÷ previsão do mês, em %. `null` sem previsão. */
  taxaValor: number | null;
  /** Alunos com alguma cobrança vencida ÷ alunos ativos, em %. */
  taxaAlunos: number | null;
  alunosEmAtraso: number;
  vencidoTotal: number;
}

/**
 * Cobranças que contam como dinheiro da academia: as da matrícula `pendente` ficam de fora (o aluno ainda não pagou a
 * primeira; é cadastro não finalizado, não inadimplência nem previsão de receita).
 */
export function cobrancasValidas(cobrancas: readonly CobrancaCeo[], matriculas: readonly MatriculaCeo[]): CobrancaCeo[] {
  const pendentes = new Set(matriculas.filter((m) => m.status === "pendente").map((m) => m.id));
  return cobrancas.filter((c) => !(c.enrollment_id && pendentes.has(c.enrollment_id)));
}

export function inadimplencia(cobrancas: readonly CobrancaCeo[], ativos: number, hoje: string): ResumoInadimplencia {
  const fin = resumoFinanceiro(cobrancas, hoje, periodoDoMes(hoje));
  const devedores = new Set<string>();
  for (const c of cobrancas) if (c.status !== "cancelado" && c.status !== "estornado" && ehVencida(c, hoje)) devedores.add(c.student_id);
  return {
    taxaValor: fin.receita > 0 ? Math.round((fin.vencidoPeriodo / fin.receita) * 1000) / 10 : null,
    taxaAlunos: ativos > 0 ? Math.round((devedores.size / ativos) * 1000) / 10 : null,
    alunosEmAtraso: devedores.size,
    vencidoTotal: fin.vencidoTotal,
  };
}

/* ---------- captação ---------- */

export interface ResumoExperimentais {
  /** Aulas já realizadas ou faltadas no período. */
  fechadas: number;
  compareceram: number;
  faltaram: number;
  matricularam: number;
  /** Compareceram ÷ (compareceram + faltaram), em %. */
  comparecimento: number | null;
  /** Matricularam ÷ compareceram, em %. */
  conversao: number | null;
}

export function resumoExperimentais(aulas: readonly ExperimentalCeo[], hoje: string, dias = 90): ResumoExperimentais {
  const inicio = somarDias(hoje, -dias);
  let compareceu = 0;
  let faltou = 0;
  let matriculou = 0;
  for (const a of aulas) {
    if (a.data < inicio || a.data > hoje) continue;
    if (a.status === "compareceu") compareceu++;
    else if (a.status === "faltou") faltou++;
    else if (a.status === "matriculou") matriculou++;
  }
  const presentes = compareceu + matriculou;
  const fechadas = presentes + faltou;
  return {
    fechadas,
    compareceram: presentes,
    faltaram: faltou,
    matricularam: matriculou,
    comparecimento: fechadas ? Math.round((presentes / fechadas) * 1000) / 10 : null,
    conversao: presentes ? Math.round((matriculou / presentes) * 1000) / 10 : null,
  };
}

/** CAC = investimento do mês ÷ alunos novos do mês. `null` sem investimento informado ou sem alunos novos. */
export function cac(investimento: number | null, novos: number): number | null {
  if (investimento === null || !(investimento >= 0) || novos <= 0) return null;
  return Math.round((investimento / novos) * 100) / 100;
}

/* ---------- tatame ---------- */

export interface OcupacaoTurma {
  id: string;
  nome: string;
  horario: string;
  /** Aulas dadas na janela (dias com chamada). */
  aulas: number;
  /** Média de presentes por aula. */
  media: number;
  /** Média ÷ capacidade, em %. */
  ocupacao: number;
}

export function ocupacaoPorTurma(
  turmas: readonly TurmaCeo[],
  presencas: readonly PresencaCeo[],
  hoje: string,
  capacidade: number,
): OcupacaoTurma[] {
  const inicio = somarDias(hoje, -(JANELA_FREQUENCIA_DIAS - 1));
  const porTurma = new Map<string, Map<string, number>>();
  for (const p of presencas) {
    if (!p.class_id || p.attended_on < inicio || p.attended_on > hoje) continue;
    const dias = porTurma.get(p.class_id) ?? new Map<string, number>();
    dias.set(p.attended_on, (dias.get(p.attended_on) ?? 0) + 1);
    porTurma.set(p.class_id, dias);
  }
  const cap = capacidade > 0 ? capacidade : 1;
  return turmas
    .map((t) => {
      const dias = porTurma.get(t.id);
      const aulas = dias?.size ?? 0;
      const total = dias ? [...dias.values()].reduce((a, b) => a + b, 0) : 0;
      const media = aulas ? Math.round((total / aulas) * 10) / 10 : 0;
      return { id: t.id, nome: t.name, horario: t.start_time.slice(0, 5), aulas, media, ocupacao: Math.min(100, Math.round((media / cap) * 100)) };
    })
    .filter((t) => t.aulas > 0)
    .sort((a, b) => b.ocupacao - a.ocupacao);
}

/* ---------- composição da base ---------- */

export interface Fatia {
  rotulo: string;
  valor: number;
}

export function porFaixa(alunos: readonly AlunoCeo[]): Fatia[] {
  const mapa = new Map<string, number>();
  for (const a of alunos) {
    if (a.status !== "ativo" && a.status !== "inadimplente") continue;
    mapa.set(a.belt, (mapa.get(a.belt) ?? 0) + 1);
  }
  return [...mapa.entries()].map(([rotulo, valor]) => ({ rotulo, valor })).sort((a, b) => b.valor - a.valor);
}

export function porPlano(matriculas: readonly MatriculaCeo[], nomes: ReadonlyMap<string, string>): Fatia[] {
  const mapa = new Map<string, number>();
  for (const m of matriculas) {
    if (m.status !== "ativa") continue;
    const nome = nomes.get(m.plan_id) ?? "Outro";
    mapa.set(nome, (mapa.get(nome) ?? 0) + 1);
  }
  return [...mapa.entries()].map(([rotulo, valor]) => ({ rotulo, valor })).sort((a, b) => b.valor - a.valor);
}

/* ---------- cruzamentos ---------- */

export interface AlunoRisco {
  id: string;
  nome: string;
  /** Mensalidade que está em jogo. */
  mensalidade: number;
  /** Dias da cobrança vencida mais antiga; 0 se está em dia. */
  diasAtraso: number;
  valorAtraso: number;
  /** Treinos por semana nas últimas 4 semanas; `null` se ainda não tem 4 semanas de casa. */
  porSemana: number | null;
  atraso: boolean;
  baixaFrequencia: boolean;
}
export interface RiscoCruzado {
  lista: AlunoRisco[];
  total: number;
  /** Atrasado E sem treinar: o cancelamento mais provável. */
  comDoisSinais: number;
  /** Soma das mensalidades dos alunos em risco (receita que pode sair). */
  mrrEmRisco: number;
}

/** Cruza cobrança (atraso) com tatame (frequência): quem tem os dois sinais vai para o topo. */
export function riscoCruzado(
  alunos: readonly AlunoCeo[],
  matriculas: readonly MatriculaCeo[],
  cobrancas: readonly CobrancaCeo[],
  presencas: readonly PresencaCeo[],
  hoje: string,
  maxLista = 10,
): RiscoCruzado {
  const inicio = somarDias(hoje, -(JANELA_FREQUENCIA_DIAS - 1));
  const treinos = new Map<string, number>();
  for (const p of presencas) if (p.attended_on >= inicio && p.attended_on <= hoje) treinos.set(p.student_id, (treinos.get(p.student_id) ?? 0) + 1);
  const ativas = new Map<string, MatriculaCeo[]>();
  for (const m of matriculas) if (m.status === "ativa") ativas.set(m.student_id, [...(ativas.get(m.student_id) ?? []), m]);
  const atraso = new Map<string, { dias: number; valor: number }>();
  for (const c of cobrancas) {
    if (c.status === "cancelado" || c.status === "estornado" || !ehVencida(c, hoje)) continue;
    const a = atraso.get(c.student_id) ?? { dias: 0, valor: 0 };
    atraso.set(c.student_id, { dias: Math.max(a.dias, diasEntre(c.due_date, hoje)), valor: a.valor + centavos(c.amount) });
  }
  const semanas = JANELA_FREQUENCIA_DIAS / 7;
  const lista: AlunoRisco[] = [];
  for (const a of alunos) {
    const ms = ativas.get(a.id);
    if (!ms) continue;
    const maisAntiga = ms.reduce((x, y) => (x.start_date < y.start_date ? x : y)).start_date;
    const madura = diasEntre(maisAntiga, hoje) >= JANELA_FREQUENCIA_DIAS;
    const porSemana = madura ? Math.round(((treinos.get(a.id) ?? 0) / semanas) * 10) / 10 : null;
    const at = atraso.get(a.id);
    const emAtraso = !!at && at.dias >= 1;
    const baixa = porSemana !== null && porSemana < MINIMO_SEMANAL_SAUDAVEL;
    if (!emAtraso && !baixa) continue;
    lista.push({
      id: a.id,
      nome: a.full_name,
      mensalidade: ms.reduce((t, m) => t + centavos(m.monthly_amount), 0) / 100,
      diasAtraso: at?.dias ?? 0,
      valorAtraso: (at?.valor ?? 0) / 100,
      porSemana,
      atraso: emAtraso,
      baixaFrequencia: baixa,
    });
  }
  const peso = (x: AlunoRisco) => (x.atraso && x.baixaFrequencia ? 2 : 1);
  lista.sort((x, y) => peso(y) - peso(x) || y.diasAtraso - x.diasAtraso || (x.porSemana ?? 99) - (y.porSemana ?? 99));
  return {
    lista: lista.slice(0, maxLista),
    total: lista.length,
    comDoisSinais: lista.filter((x) => x.atraso && x.baixaFrequencia).length,
    mrrEmRisco: Math.round(lista.reduce((t, x) => t + x.mensalidade * 100, 0)) / 100,
  };
}

export interface SaidaRecente {
  quando: string;
  aluno: string;
  plano: string;
  /** Dias entre o começo da matrícula e o cancelamento. */
  diasDeCasa: number;
  mensalidade: number;
  motivo: string | null;
}

/** Últimos cancelamentos com o contexto que explica a saída (tempo de casa, plano, valor, motivo digitado). */
export function ultimasSaidas(
  matriculas: readonly MatriculaCeo[],
  cancelamentos: readonly CancelamentoCeo[],
  alunos: readonly AlunoCeo[],
  planos: ReadonlyMap<string, string>,
  max = 8,
): SaidaRecente[] {
  const mat = new Map(matriculas.map((m) => [m.id, m]));
  const nome = new Map(alunos.map((a) => [a.id, a.full_name]));
  return [...cancelamentos]
    .sort((a, b) => (a.cancelado_em < b.cancelado_em ? 1 : -1))
    .flatMap((c) => {
      const m = mat.get(c.enrollment_id);
      if (!m) return [];
      const dia = diaDe(c.cancelado_em);
      return [
        {
          quando: dia,
          aluno: nome.get(m.student_id) ?? "Aluno",
          plano: planos.get(m.plan_id) ?? "Outro",
          diasDeCasa: Math.max(0, diasEntre(m.start_date, dia)),
          mensalidade: Number(m.monthly_amount) || 0,
          motivo: c.motivo?.trim() ? c.motivo.trim() : null,
        },
      ];
    })
    .slice(0, max);
}

export interface ResumoCadastros {
  /** Matrículas que ainda não pagaram a primeira cobrança. */
  pendentes: number;
  /** Mensalidade que entraria se todas fechassem. */
  potencial: number;
  /** Dias do cadastro mais antigo; `null` sem pendentes. */
  maisAntigo: number | null;
  /** Pausas (trava) em aberto e o quanto deixam de entrar por mês. */
  travadas: number;
  mrrTravado: number;
}

export function resumoCadastros(matriculas: readonly MatriculaCeo[], hoje: string): ResumoCadastros {
  const pend = matriculas.filter((m) => m.status === "pendente");
  const trav = matriculas.filter((m) => m.status === "suspensa");
  return {
    pendentes: pend.length,
    potencial: pend.reduce((t, m) => t + centavos(m.monthly_amount), 0) / 100,
    maisAntigo: pend.length ? Math.max(...pend.map((m) => diasEntre(m.start_date, hoje))) : null,
    travadas: trav.length,
    mrrTravado: trav.reduce((t, m) => t + centavos(m.monthly_amount), 0) / 100,
  };
}

export interface AlertaDeDados {
  chave: string;
  titulo: string;
  quantidade: number;
  detalhe: string;
}

/**
 * Cruza as tabelas entre si e lista o que não fecha. Cada alerta é uma pergunta para a administração (e uma pista de
 * bug): o painel do CEO só é confiável se esta lista estiver vazia ou explicada.
 */
export function saudeDosDados(
  alunos: readonly AlunoCeo[],
  matriculas: readonly MatriculaCeo[],
  cobrancas: readonly CobrancaCeo[],
  presencas: readonly PresencaCeo[],
  hoje: string,
): AlertaDeDados[] {
  const alertas: AlertaDeDados[] = [];
  const ativa = new Set(matriculas.filter((m) => m.status === "ativa").map((m) => m.student_id));
  const comMatricula = new Set(matriculas.map((m) => m.student_id));
  const aluno = new Map(alunos.map((a) => [a.id, a]));
  const treina = (st: string) => st === "ativo" || st === "inadimplente";

  const semAtiva = alunos.filter((a) => treina(a.status) && !ativa.has(a.id));
  if (semAtiva.length)
    alertas.push({ chave: "aluno-sem-matricula-ativa", titulo: "Aluno ativo sem matrícula ativa", quantidade: semAtiva.length, detalhe: "Aparece como ativo no painel da academia, mas não paga nem tem plano: cadastro de teste, matrícula que não finalizou ou encerrada sem inativar o aluno." });
  const inativoComAtiva = [...ativa].filter((id) => aluno.has(id) && !treina(aluno.get(id)!.status));
  if (inativoComAtiva.length)
    alertas.push({ chave: "matricula-ativa-aluno-inativo", titulo: "Matrícula ativa com aluno inativo", quantidade: inativoComAtiva.length, detalhe: "Está sendo cobrado, mas o cadastro diz que não treina. Revisar o status do aluno." });
  const semNada = alunos.filter((a) => !comMatricula.has(a.id));
  if (semNada.length)
    alertas.push({ chave: "aluno-sem-matricula", titulo: "Aluno sem nenhuma matrícula", quantidade: semNada.length, detalhe: "Cadastro solto: nunca foi matriculado ou a matrícula foi apagada." });
  const pendentes = new Set(matriculas.filter((m) => m.status === "pendente").map((m) => m.id));
  const vencidasPendentes = cobrancas.filter((c) => c.enrollment_id && pendentes.has(c.enrollment_id) && ehVencida(c, hoje) && c.status !== "cancelado");
  if (vencidasPendentes.length)
    alertas.push({ chave: "vencida-de-cadastro-pendente", titulo: "Cobrança vencida de cadastro não finalizado", quantidade: vencidasPendentes.length, detalhe: "O aluno nunca pagou a primeira cobrança. Não entra na inadimplência do painel; é lead para o comercial." });
  const canceladas = new Set(matriculas.filter((m) => m.status === "cancelada" || m.status === "encerrada").map((m) => m.id));
  const dividaDeSaida = cobrancas.filter((c) => c.enrollment_id && canceladas.has(c.enrollment_id) && ehVencida(c, hoje) && c.status !== "cancelado" && c.status !== "estornado");
  if (dividaDeSaida.length)
    alertas.push({ chave: "divida-de-matricula-cancelada", titulo: "Dívida de matrícula já cancelada", quantidade: dividaDeSaida.length, detalhe: "Cobrança vencida mantida no cancelamento: dinheiro a recuperar de quem já saiu." });
  const futuras = matriculas.filter((m) => m.status === "ativa" && m.start_date > hoje);
  if (futuras.length)
    alertas.push({ chave: "ativa-com-inicio-futuro", titulo: "Matrícula ativa com início no futuro", quantidade: futuras.length, detalhe: "Data de início depois de hoje: não entra nas contas de entrada e permanência." });
  const duplicadas = [...ativa].filter((id) => matriculas.filter((m) => m.student_id === id && m.status === "ativa").length > 1);
  if (duplicadas.length)
    alertas.push({ chave: "duas-matriculas-ativas", titulo: "Aluno com mais de uma matrícula ativa", quantidade: duplicadas.length, detalhe: "Pode estar sendo cobrado em dobro. O MRR soma as duas." });
  const desde = somarDias(hoje, -(JANELA_FREQUENCIA_DIAS - 1));
  const recentes = presencas.filter((p) => p.attended_on >= desde && p.attended_on <= hoje).length;
  if (ativa.size >= 10 && recentes / ativa.size < 0.5)
    alertas.push({ chave: "poucas-presencas", titulo: "Poucas presenças registradas", quantidade: recentes, detalhe: `Só ${recentes} presença(s) nas últimas 4 semanas para ${ativa.size} alunos ativos. Confirme se o terminal facial e o "Cheguei!" estão sendo usados: sem presença não há frequência nem risco de evasão.` });
  return alertas;
}

export interface Maturidade {
  primeiraMatricula: string | null;
  diasDeHistorico: number;
  /** Primeiro dia em que cada indicador passa a ter base. */
  churnDesde: string | null;
  frequenciaDesde: string | null;
  retencaoDesde: string | null;
}

/** O sistema só enxerga o que já aconteceu: diz desde quando cada indicador tem histórico para ser lido. */
export function maturidade(matriculas: readonly MatriculaCeo[], hoje: string): Maturidade {
  const datas = matriculas.filter(comecou).map((m) => m.start_date);
  if (!datas.length) return { primeiraMatricula: null, diasDeHistorico: 0, churnDesde: null, frequenciaDesde: null, retencaoDesde: null };
  const primeira = datas.reduce((a, b) => (a < b ? a : b));
  return {
    primeiraMatricula: primeira,
    diasDeHistorico: Math.max(0, diasEntre(primeira, hoje)),
    churnDesde: `${somarMeses(primeira.slice(0, 7), 1)}-01`,
    frequenciaDesde: somarDias(primeira, JANELA_FREQUENCIA_DIAS),
    retencaoDesde: somarDias(primeira, 90),
  };
}

/* ---------- semáforo ---------- */

export type Sinal = "bom" | "atencao" | "ruim" | "neutro";

/** `menorMelhor`: churn, inadimplência. Senão, maior é melhor: retenção, frequência, conversão. */
export function sinal(valor: number | null, limites: { bom: number; atencao: number; menorMelhor?: boolean }): Sinal {
  if (valor === null) return "neutro";
  if (limites.menorMelhor) return valor <= limites.bom ? "bom" : valor <= limites.atencao ? "atencao" : "ruim";
  return valor >= limites.bom ? "bom" : valor >= limites.atencao ? "atencao" : "ruim";
}

/** Metas de mercado do jiu-jitsu usadas nos semáforos. */
export const METAS = {
  churn: { bom: 5, atencao: 7, menorMelhor: true },
  retencao90: { bom: 70, atencao: 55 },
  frequencia: { bom: 2, atencao: 1.5 },
  comparecimento: { bom: 70, atencao: 50 },
  conversao: { bom: 50, atencao: 30 },
  inadimplencia: { bom: 3, atencao: 8, menorMelhor: true },
  ocupacao: { bom: 60, atencao: 35 },
} as const;
