/**
 * Regras de data da geração automática de mensalidades. Funções puras (sem banco nem relógio): o servidor passa a
 * data de hoje de Brasília (`brtParts(...).todayISO`). Todas as datas são `YYYY-MM-DD`, calculadas em UTC para não
 * depender do fuso do servidor.
 */

/** De quantos em quantos meses cada ciclo é cobrado: mensal = todo mês; semestral e anual = uma cobrança por ciclo. */
const PASSO_EM_MESES: Record<string, number> = { mensal: 1, semestral: 6, anual: 12 };

export function passoEmMeses(ciclo: string): number {
  return PASSO_EM_MESES[ciclo] ?? 1;
}

const DIA_MS = 86_400_000;

function partes(iso: string): { ano: number; mes: number; dia: number } {
  const [a, m, d] = iso.split("-").map(Number);
  return { ano: a as number, mes: m as number, dia: d as number };
}

const doisDigitos = (n: number) => String(n).padStart(2, "0");

function ultimoDiaDoMes(ano: number, mes: number): number {
  return new Date(Date.UTC(ano, mes, 0)).getUTCDate();
}

/**
 * Próximo vencimento depois de `ultimo`: soma `passoMeses` meses e usa o dia de vencimento da matrícula, limitado ao
 * último dia do mês (dia 31 em fevereiro vira 28 ou 29; no mês seguinte volta ao 31).
 */
export function proximoVencimento(ultimo: string, diaVencimento: number, passoMeses: number): string {
  const { ano, mes } = partes(ultimo);
  const indice = ano * 12 + (mes - 1) + passoMeses;
  const novoAno = Math.floor(indice / 12);
  const novoMes = (indice % 12) + 1;
  const dia = Math.min(diaVencimento, ultimoDiaDoMes(novoAno, novoMes));
  return `${novoAno}-${doisDigitos(novoMes)}-${doisDigitos(dia)}`;
}

/** Dias de `de` até `ate` (negativo se `ate` for anterior). */
export function diasEntre(de: string, ate: string): number {
  const a = partes(de);
  const b = partes(ate);
  return Math.round((Date.UTC(b.ano, b.mes - 1, b.dia) - Date.UTC(a.ano, a.mes - 1, a.dia)) / DIA_MS);
}

/** A cobrança do próximo vencimento já deve existir quando faltam `antecedenciaDias` dias ou menos. */
export function deveGerar(proximo: string, hoje: string, antecedenciaDias: number): boolean {
  return diasEntre(hoje, proximo) <= antecedenciaDias;
}

/** `MM/AAAA` do vencimento, para a descrição da cobrança. */
export function rotuloCompetencia(vencimento: string): string {
  const { ano, mes } = partes(vencimento);
  return `${doisDigitos(mes)}/${ano}`;
}

/**
 * Até quantos dias à frente as parcelas já ficam criadas. Mensal: só a do mês que vem (10 dias antes). Semestral e
 * anual: o ciclo todo aparece de uma vez (6 ou 12 parcelas mensais) e o sistema renova sozinho à medida que passam.
 */
export function antecedenciaDoCiclo(ciclo: string, padraoMensal = 10): number {
  if (ciclo === "semestral") return 186;
  if (ciclo === "anual") return 366;
  return padraoMensal;
}

/** Primeiro vencimento de dia `diaVencimento` que não seja anterior a `hoje` (o de hoje vale). */
export function proximoVencimentoApos(hoje: string, diaVencimento: number): string {
  const { ano, mes, dia } = partes(hoje);
  const doMes = Math.min(diaVencimento, ultimoDiaDoMes(ano, mes));
  if (doMes >= dia) return `${ano}-${doisDigitos(mes)}-${doisDigitos(doMes)}`;
  return proximoVencimento(`${ano}-${doisDigitos(mes)}-01`, diaVencimento, 1);
}
