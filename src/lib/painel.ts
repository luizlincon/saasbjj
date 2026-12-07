import { periodoDoMes, type Periodo } from "./periodo";

/**
 * Contas do painel da administração. Funções puras: recebem as cobranças, a data de hoje (Brasília) e o período.
 *
 * Definições (todas pelo VENCIMENTO da cobrança dentro do período, sem contar canceladas e estornadas):
 *  - Recebido    = cobranças pagas;
 *  - A vencer    = pendentes com vencimento de hoje em diante;
 *  - Vencido     = vencidas, ou pendentes com vencimento antes de hoje (o Asaas pode atrasar o aviso de vencimento);
 *  - Previsão    = Recebido + A vencer + Vencido do período. As contas fecham.
 *
 * `vencidoTotal` é a dívida de TODOS os meses (dívida antiga continua sendo dívida): vai no texto de apoio do cartão
 * "Vencido" quando for maior que o vencido do período.
 */

export interface CobrancaPainel {
  amount: number | string;
  due_date: string;
  status: string;
}

export interface ResumoFinanceiro {
  /** Previsão do período: recebido + a vencer + vencido. */
  receita: number;
  recebido: number;
  aVencer: number;
  /** Vencido com vencimento dentro do período (entra na previsão). */
  vencidoPeriodo: number;
  /** Vencido de todos os meses. */
  vencidoTotal: number;
}

const IGNORADAS = new Set(["cancelado", "estornado"]);

const centavos = (v: number | string) => Math.round(Number(v) * 100) || 0;

export function ehVencida(c: CobrancaPainel, hoje: string): boolean {
  return c.status === "vencido" || (c.status === "pendente" && c.due_date < hoje);
}

export function resumoFinanceiro(
  cobrancas: readonly CobrancaPainel[],
  hoje: string,
  periodo: Pick<Periodo, "inicio" | "fim"> = periodoDoMes(hoje),
): ResumoFinanceiro {
  let recebido = 0;
  let aVencer = 0;
  let vencidoPeriodo = 0;
  let vencidoTotal = 0;

  for (const c of cobrancas) {
    if (IGNORADAS.has(c.status)) continue;
    const valor = centavos(c.amount);
    const vencida = ehVencida(c, hoje);
    const noPeriodo = c.due_date >= periodo.inicio && c.due_date <= periodo.fim;

    if (vencida) vencidoTotal += valor;
    if (!noPeriodo) continue;
    if (c.status === "pago") recebido += valor;
    else if (vencida) vencidoPeriodo += valor;
    else if (c.status === "pendente") aVencer += valor;
  }

  return {
    receita: (recebido + aVencer + vencidoPeriodo) / 100,
    recebido: recebido / 100,
    aVencer: aVencer / 100,
    vencidoPeriodo: vencidoPeriodo / 100,
    vencidoTotal: vencidoTotal / 100,
  };
}

/** "Alunos ativos" = quem está matriculado e treinando, em dia ou não. Suspensos, inativos e cancelados ficam de fora. */
/** Alunos distintos com cobrança em atraso (vencida, ou pendente com vencimento antes de hoje): é o que a tela de Inadimplência lista. */
export function alunosEmAtraso(cobrancas: ReadonlyArray<CobrancaPainel & { student_id?: string | null }>, hoje: string): number {
  const ids = new Set<string>();
  for (const c of cobrancas) {
    if (IGNORADAS.has(c.status) || !ehVencida(c, hoje) || !c.student_id) continue;
    ids.add(c.student_id);
  }
  return ids.size;
}

export function contarAlunos(alunos: ReadonlyArray<{ status: string }>): { ativos: number; inadimplentes: number } {
  let ativos = 0;
  let inadimplentes = 0;
  for (const a of alunos) {
    if (a.status === "ativo") ativos++;
    else if (a.status === "inadimplente") {
      ativos++;
      inadimplentes++;
    }
  }
  return { ativos, inadimplentes };
}
