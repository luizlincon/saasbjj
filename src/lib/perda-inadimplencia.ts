/** Quanto a mensalidade em atraso custa por mês e por ano. Só aritmética com os números que o dono informa. */
export function perdaDaInadimplencia(alunos: number, mensalidade: number, percentualEmAtraso: number): { mes: number; ano: number } {
  const mes = Math.round(alunos * mensalidade * (percentualEmAtraso / 100));
  return { mes, ano: mes * 12 };
}
